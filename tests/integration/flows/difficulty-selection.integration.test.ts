import assert from "node:assert/strict"
import test from "node:test"
import { CURATED_TRACK_DIFFICULTY } from "@/lib/curated-track-difficulty"
import { CURATED_TRACKS, selectDailyTracks } from "@/lib/curated-tracks"
import { getMediumPool, MediumTrackPoolError, selectCalibratedTracks } from "@/lib/calibrated-selection"
import { getEligibleLyricsSnippetIndices } from "@/lib/lyrics-clues"
import { selectGenrePracticeTracks } from "@/lib/genre-progress"
import { getLyricsTrackId, selectLyricsRunTracks } from "@/lib/lyrics-runs"
import {
  getDifficultyBand,
  getDifficultyProfile,
  getTrackDifficultyKey,
  isRecognitionWindowApproved,
} from "@/lib/track-difficulty"
import type { TrackGenre } from "@/lib/tracks"

const GENRES: TrackGenre[] = ["vpop", "usuk", "rap"]

function assertMedium(track: (typeof CURATED_TRACKS)[number], mode: "audio" | "lyrics") {
  const profile = getDifficultyProfile(track, CURATED_TRACK_DIFFICULTY)
  assert.equal(getDifficultyBand(profile, mode), "medium")
  assert.equal(profile?.calibrationStatus, "editorial")
  assert.equal(isRecognitionWindowApproved(profile), true)
}

test("curated mode selectors publish only the calibrated Medium contract", async (t) => {
  await t.test("Daily is deterministic and contains one Medium track per genre", () => {
    const first = selectDailyTracks("2026-09-01")
    const second = selectDailyTracks("2026-09-01")

    assert.deepEqual(first, second)
    assert.equal(first.length, 3)
    assert.deepEqual(
      first.map((track) => track.genre).sort(),
      ["rap", "usuk", "vpop"]
    )
    assert.equal(new Set(first.map((track) => track.uri)).size, 3)
    for (const track of first) {
      assertMedium(track, "audio")
      assert.equal(track.dailyEligible, true)
      assert.equal(track.audioAnalysisStatus, "approved")
    }
  })

  await t.test("Genre Practice selects five Medium tracks without repeating artists", () => {
    for (const genre of GENRES) {
      const tracks = selectGenrePracticeTracks(genre, `integration-${genre}`)
      assert.equal(tracks.length, 5)
      assert.equal(new Set(tracks.map((track) => track.uri)).size, 5)
      assert.equal(new Set(tracks.map((track) => track.artists.toLowerCase())).size, 5)
      assert.ok(tracks.every((track) => track.genre === genre))
      tracks.forEach((track) => assertMedium(track, "audio"))
    }
  })

  await t.test("each genre reaches the ten-track Medium target and has usable lyric clues", () => {
    for (const genre of GENRES) {
      const audioPool = getMediumPool(CURATED_TRACKS, "audio", genre, CURATED_TRACK_DIFFICULTY)
      const lyricPool = getMediumPool(CURATED_TRACKS, "lyrics", genre, CURATED_TRACK_DIFFICULTY)
      assert.ok(audioPool.length >= 10, `${genre} audio pool should reach the target of ten`)
      assert.ok(lyricPool.length >= 2, `${genre} lyric pool should contain at least two tracks`)
      assert.ok(lyricPool.every((track) => getEligibleLyricsSnippetIndices(track).length > 0))
    }
  })

  await t.test("Lyrics Quick Mix keeps the 2-2-1 mix and Medium lyric profiles", () => {
    const tracks = selectLyricsRunTracks({ runId: "integration-lyrics" })
    const counts = tracks.reduce<Record<string, number>>((result, track) => {
      result[track.genre ?? "unknown"] = (result[track.genre ?? "unknown"] ?? 0) + 1
      return result
    }, {})

    assert.equal(tracks.length, 5)
    assert.equal(new Set(tracks.map(getLyricsTrackId)).size, 5)
    assert.deepEqual(Object.values(counts).sort((left, right) => left - right), [1, 2, 2])
    assert.equal(new Set(tracks.map((track) => track.artists.toLowerCase())).size, 5)
    assert.ok(tracks.every((track) => (track.lyricsSnippets?.length ?? 0) > 0))
    tracks.forEach((track) => assertMedium(track, "lyrics"))
  })

  await t.test("difficulty keys remain stable for the published tracks", () => {
    for (const track of CURATED_TRACKS) {
      assert.equal(getTrackDifficultyProfileKey(track), getTrackDifficultyKey(track))
    }
  })

  await t.test("unrated live candidates fail closed instead of falling back silently", () => {
    const reviewedTrack = CURATED_TRACKS.find((track) => track.genre === "vpop" && track.challengeId === "vpop-nang-tho")
    assert.ok(reviewedTrack)
    const unratedLiveCandidate = {
      ...reviewedTrack,
      challengeId: "live-2026-09-01-vpop-unknown",
    }

    assert.throws(
      () => selectCalibratedTracks({
        tracks: [unratedLiveCandidate],
        mode: "audio",
        genre: "vpop",
        count: 1,
        seed: "unrated-live",
        profiles: CURATED_TRACK_DIFFICULTY,
      }),
      (error: unknown) => {
        assert.ok(error instanceof MediumTrackPoolError)
        assert.equal(error.available, 0)
        return true
      }
    )
  })
})

function getTrackDifficultyProfileKey(track: (typeof CURATED_TRACKS)[number]) {
  const profile = getDifficultyProfile(track, CURATED_TRACK_DIFFICULTY)
  assert.ok(profile)
  return profile.trackKey
}
