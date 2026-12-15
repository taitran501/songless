import test from "node:test"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { validateCatalog, asGameTrack } from "@/features/catalog/manifest"
import { CURATED_TRACK_DIFFICULTY } from "@/lib/curated-track-difficulty"
import { createDailySnapshot, parseDailySnapshot, stableStringify } from "@/lib/daily-snapshot"
import { parseDailyResponse } from "@/lib/daily-response"
import { dailyTracks } from "@/tests/fixtures/tracks"
import { selectDailyTracks } from "@/lib/curated-tracks"

const entry = {
  id: "test-song",
  title: "Test Song",
  artists: ["Artist"],
  provider: "fixture",
  genre: "vpop",
  sourceUrl: "https://example.org/source",
  license: "CC0-1.0",
  attribution: "Test artist",
  rightsVerified: true,
  evidence: "https://example.org/rights",
  hash: "a".repeat(64),
  status: "approved",
  durationMs: 60000,
  audioStartMs: 5000,
  playbackUrl: "/clips/" + "b".repeat(64) + ".mp3",
  difficulty: {
    ...Object.values(CURATED_TRACK_DIFFICULTY)[0],
    trackKey: "test-song",
    recognitionWindow: {
      startSeconds: 5,
      hasVocal: true,
      titleLeak: false,
      reason: "Clear initial vocal",
    },
  },
}

test("only reviewed clips of sufficient duration and verified origin enter the catalog", () => {
  for (const changes of [
    { rightsVerified: false },
    { evidence: "" },
    { license: "unknown" },
    { durationMs: 16000 },
    { audioStartMs: 500 },
    { lyricsSnippets: ["unsupported"] },
    { playbackUrl: "https://example.org/clip.mp3" },
  ]) {
    assert.throws(() => validateCatalog([{ ...entry, ...changes }]))
  }
  assert.throws(() => validateCatalog([entry, entry]), /Duplicate/)
  const clip = asGameTrack(validateCatalog([entry])[0])
  assert.equal(clip.audioStartSeconds, 0)
  const tracks = dailyTracks.map((t) => (t.genre === "vpop" ? clip : t))
  const snapshot = createDailySnapshot({ dateKey: "2026-12-15", tracks, source: "curated" })
  assert.deepEqual(parseDailySnapshot(snapshot), snapshot)
  assert.equal(
    parseDailyResponse({ ...snapshot, snapshotVersion: 2 }, snapshot.dateKey).find(
      (t) => t.source === "clip"
    )?.uri,
    clip.uri
  )
})

test("existing v1 snapshots remain readable with their original checksums", () => {
  const snapshot = createDailySnapshot({
    dateKey: "2026-12-15",
    tracks: dailyTracks,
    source: "curated",
  })
  const legacy = {
    schemaVersion: 1,
    tracks: snapshot.tracks,
    dateKey: snapshot.dateKey,
    generatedAt: snapshot.generatedAt,
    source: snapshot.source,
  }
  const checksum = "sha256:" + createHash("sha256").update(stableStringify(legacy)).digest("hex")
  assert.equal(parseDailySnapshot({ ...legacy, checksum }).schemaVersion, 1)
})

test("no reused Daily track within the last seven published days when pool permits", () => {
  const history: ReturnType<typeof selectDailyTracks>[] = []
  for (let i = 1; i <= 30; i++) {
    const selected = selectDailyTracks("2026-12-" + String(i).padStart(2, "0"), undefined, history)
    const previous = new Set(history.flat().map((t) => t.uri))
    assert.ok(selected.every((t) => !previous.has(t.uri)))
    history.unshift(selected)
    history.splice(7)
  }
})
