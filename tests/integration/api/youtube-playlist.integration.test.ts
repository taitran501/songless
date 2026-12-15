import assert from "node:assert/strict"
import test from "node:test"
import { NextRequest } from "next/server"
import { GET } from "@/app/api/youtube/playlist/route"

import { CURATED_TRACKS } from "@/lib/curated-tracks"
const meta = { items: [{ snippet: { title: "Integration Playlist" } }] }
const videos = {
  items: [CURATED_TRACKS[0].videoId, "not-approved"].map((videoId) => ({
    snippet: { title: "Song", resourceId: { videoId } },
  })),
}

function request(input = "PLintegration12345678") {
  return new NextRequest(`http://localhost/api/youtube/playlist?url=${encodeURIComponent(input)}`)
}

test("YouTube playlist API contract", async (t) => {
  const previousKey = process.env.YOUTUBE_DATA_API_KEY
  process.env.YOUTUBE_DATA_API_KEY = "test"
  const previousFetch = globalThis.fetch
  t.after(() => {
    if (previousKey) process.env.YOUTUBE_DATA_API_KEY = previousKey
    else delete process.env.YOUTUBE_DATA_API_KEY
    globalThis.fetch = previousFetch
  })

  await t.test("returns normalized YouTube tracks and playlist metadata", async () => {
    globalThis.fetch = async (url) =>
      Response.json(String(url).includes("playlistItems") ? videos : meta)

    const response = await GET(request())
    assert.equal(response.status, 200)
    assert.equal(response.headers.get("x-playlist-name"), "Integration%20Playlist")
    assert.equal(response.headers.get("x-playlist-scanned"), "2")
    assert.deepEqual(await response.json(), [CURATED_TRACKS[0]])
  })

  await t.test("paginates, deduplicates and caps import at four pages", async () => {
    let pages = 0
    globalThis.fetch = async (url) => {
      if (!String(url).includes("playlistItems")) return Response.json(meta)
      const params = new URL(String(url)).searchParams
      assert.equal(params.get("maxResults"), "50")
      assert.equal(params.get("pageToken"), pages ? String(pages) : null)
      return Response.json({ ...videos, nextPageToken: String(++pages) })
    }
    const result = await GET(request())
    assert.equal(pages, 4)
    assert.equal(result.headers.get("x-playlist-truncated"), "true")
    assert.equal((await result.json()).length, 1)
  })

  await t.test("reports missing key, private playlists and quota exhaustion", async () => {
    delete process.env.YOUTUBE_DATA_API_KEY
    assert.equal((await GET(request())).status, 503)
    process.env.YOUTUBE_DATA_API_KEY = "test"
    globalThis.fetch = async () => Response.json({ items: [] })
    assert.equal((await GET(request())).status, 404)
    globalThis.fetch = async () =>
      Response.json({ error: { errors: [{ reason: "quotaExceeded" }] } }, { status: 403 })
    assert.equal((await GET(request())).status, 429)
  })

  await t.test("fails closed for malformed, empty, and provider-timeout responses", async () => {
    globalThis.fetch = async () => new Response("<html></html>", { status: 200 })
    assert.equal((await GET(request())).status, 422)

    globalThis.fetch = async (url) =>
      Response.json(String(url).includes("playlistItems") ? { items: [] } : meta)
    assert.equal((await GET(request("PLemptyplaylist1234567"))).status, 422)

    globalThis.fetch = async () => {
      throw new Error("network down")
    }
    const timeoutResponse = await GET(request("PLproviderfailure1234"))
    assert.equal(timeoutResponse.status, 502)
    assert.match((await timeoutResponse.json()).error, /timed out|failed/i)
  })

  await t.test("rejects missing and invalid playlist inputs before provider access", async () => {
    let fetchCalled = false
    globalThis.fetch = async () => {
      fetchCalled = true
      return Response.json(meta)
    }

    const missing = await GET(new NextRequest("http://localhost/api/youtube/playlist"))
    assert.equal(missing.status, 400)
    assert.equal(fetchCalled, false)

    const invalid = await GET(request("not-valid"))
    assert.equal(invalid.status, 400)
    assert.equal(fetchCalled, false)
  })
})
