import { test } from "node:test"
import assert from "node:assert/strict"
import { buildDiscoveryLyrics } from "@/features/catalog/lyrics-discovery"
import { discoverySchema } from "@/features/catalog/discovery"
import { extractDynamicSnippets } from "@/lib/lyrics-extractor"
import catalog from "@/data/catalog/discovery.json"

const songs = discoverySchema.parse(catalog)
const line = "Over the rooftops the stars are still dancing when morning comes around"
test("new lyrics use only short usable passages and rotate songs and artists", async () => {
  const lookup = async () => line
  const signal = new AbortController().signal
  const first = await buildDiscoveryLyrics(songs, "one", [], signal, lookup)
  assert.equal(first.length, 5)
  assert.equal(new Set(first.map((s) => s.credits[0].id)).size, 5)
  const ids = first.map((s) => s.song)
  const second = await buildDiscoveryLyrics(songs, "one", ids, signal, lookup)
  assert.equal(second.length, 5)
  assert.ok(second.every((s) => !ids.includes(s.song) && s.snippet === line))
})
test("rejects repetitive lines, skips misses and bounds catalog lookups", async () => {
  assert.deepEqual(extractDynamicSnippets("hey ".repeat(15), { name: "Sky", artists: "Cloud" }), [])
  let calls = 0
  const result = await buildDiscoveryLyrics(
    songs,
    "two",
    [],
    new AbortController().signal,
    async () => {
      calls++
      return null
    }
  )
  assert.deepEqual(result, [])
  assert.ok(calls <= 10 && calls > 0)
})
