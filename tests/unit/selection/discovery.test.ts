import { maskTitle } from "@/features/game/domain/title-clue"
import assert from "node:assert/strict"
import test from "node:test"
import { matchSongs } from "@/features/catalog/match-song"
import { discoverySchema, distinctSongs, genres, selectMix } from "@/features/catalog/discovery"
import { isCorrectGuess } from "@/lib/guessing"
import { hasApprovedAudioStart } from "@/lib/tracks"
import { checkVideos } from "@/infrastructure/providers/youtube-embed"
import bootstrap from "@/data/catalog/discovery.json"

const video = "aaaaaaaaaaa"
const base = { song: "Q1", performer: "Q2", video, artist: "Mây", title: "3 chiếc lá" }
function match(title: string, author_name = "MayVEVO") {
  return matchSongs([base], new Map([[video, { title, author_name }]]), "vpop")
}
test("matches Vietnamese title variants with artist evidence and no song-specific rules", () => {
  const songs = match("MÂY - Ba Chiec La (Official Music Video)")
  assert.equal(songs.length, 1)
  assert.equal(match("3 chiếc lá", "Someone else").length, 0)
  assert.equal(match("Mây - 3 chiếc lá mới").length, 0)
  for (const tag of [
    "Remix",
    "slowed + reverb",
    "live",
    "karaoke",
    "Sped-up",
    "cover",
    "mash up",
    "reaction",
    "instrumental",
  ]) {
    assert.equal(match("Mây - 3 chiếc lá (" + tag + ")").length, 0, tag)
  }
  const track = selectMix([...songs, ...discoverySchema.parse(bootstrap)], "vpop", "test", [])[0]
  assert.ok(isCorrectGuess({ target: { ...track, name: base.title }, guess: "ba chiec la" }))
})
test("joins credits per video, ranks audio first, preserves same titles by different artists", () => {
  const other = "bbbbbbbbbbb"
  const rows = [
    base,
    { ...base, video: other },
    { ...base, performer: "Q5", artist: "Song", video: other },
  ]
  const songs = matchSongs(
    rows,
    new Map([
      [video, { title: "3 chiếc lá (Official Video)", author_name: "MayVEVO" }],
      [other, { title: "Mây & Song - 3 chiếc lá (Official Audio)", author_name: "Mây" }],
    ]),
    "vpop"
  )
  assert.equal(songs.length, 1)
  assert.equal(songs[0].video, other)
  assert.equal(songs[0].credits.length, 2)
  const copy = { ...songs[0], song: "Q3", video: "ccccccccccc" }
  assert.equal(distinctSongs([...songs, copy]).length, 1)
  assert.equal(
    distinctSongs([...songs, { ...copy, credits: [{ id: "Q7", name: "Someone else" }] }]).length,
    2
  )
})
test("generated inventory has unique songs and supports fresh unranked runs", () => {
  const catalog = discoverySchema.parse(bootstrap)
  assert.equal(distinctSongs(catalog).length, catalog.length)
  for (const genre of genres) {
    const tracks = selectMix(catalog, genre, "one", [])
    assert.equal(tracks.length, 5)
    assert.ok(
      tracks.every(
        (t) => t.genre === genre && !hasApprovedAudioStart(t) && t.dailyEligible === false
      )
    )
    const recent = tracks.map((t) => t.challengeId!.slice(3))
    assert.deepEqual(selectMix(catalog, genre, "one", []), tracks)
    assert.ok(
      selectMix(catalog, genre, "one", recent).every(
        (t) => !recent.includes(t.challengeId!.slice(3))
      )
    )
  }
  assert.throws(() => selectMix([], "vpop", "test", []))
})
test("checks each video once and keeps temporary errors distinct from unavailable videos", async () => {
  let calls = 0
  const checks = await checkVideos(
    ["one", "one", "two"],
    new AbortController().signal,
    async (id) => {
      calls++
      if (id === "two") throw new Error("timeout")
      return null
    }
  )
  assert.equal(calls, 2)
  assert.equal(checks.get("one"), null)
  assert.ok(!checks.has("two"))
})

test("blocked embeds offer progressive clues without spelling the entire title", () => {
  assert.equal(maskTitle("Đêm 2", 0, 6), "••• •")
  assert.equal(maskTitle("Đêm 2", 3, 6), "Đê• •")
  assert.equal(maskTitle("Đêm 2", 5, 6), "Đêm •")
  assert.equal(maskTitle("i", 5, 6), "•")
})
