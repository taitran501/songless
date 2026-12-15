import test from "node:test"
import assert from "node:assert/strict"
import { GET as cron } from "@/app/api/cron/discovery/route"
import { loadCatalog, refreshCatalog } from "@/infrastructure/providers/discovery"
import type { Song } from "@/features/catalog/discovery"

test("discovery cron refuses anonymous calls", async () => {
  const response = await cron(new Request("http://localhost/api/cron/discovery"))
  assert.ok([401, 503].includes(response.status))
})
test("catalog refresh persists only validated rows and survives a provider outage", async (t) => {
  const previous = globalThis.fetch
  t.after(() => {
    globalThis.fetch = previous
  })
  let saved: Song[] = []
  const db = {
    get: async () => saved,
    set: async (_: string, songs: Song[]) => {
      saved = songs
    },
  } as unknown as Parameters<typeof refreshCatalog>[1]
  const prior = await loadCatalog(db)
  const value = (value: string) => ({ value })
  const row = {
    song: value("http://www.wikidata.org/entity/Q987654321"),
    performer: value("http://www.wikidata.org/entity/Q123"),
    video: value("abcdefghijk"),
    title: value("New single"),
    artist: value("Some Artist"),
  }
  globalThis.fetch = async (url) =>
    String(url).includes("sparql")
      ? Response.json({ results: { bindings: [row, { ...row, video: value("../bad") }] } })
      : Response.json({
          title: "Some Artist - New single (Official Video)",
          author_name: "SomeArtistVEVO",
        })
  const result = await refreshCatalog(1, db)
  assert.equal(result.total, prior.length + 1)
  assert.equal(saved.at(-1)?.song, "Q987654321")
  globalThis.fetch = async () => new Response("", { status: 503 })
  await assert.rejects(refreshCatalog(1, db))
  assert.equal((await loadCatalog(db)).length, result.total)
})
