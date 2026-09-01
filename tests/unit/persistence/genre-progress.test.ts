import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  completeGenreRunRecord,
  EMPTY_GENRE_PROGRESS,
  readRecentGenreTrackKeys,
  rememberGenreRun,
  selectGenrePracticeTracks,
  updateRunStreak,
} from "@/lib/genre-progress"
import type { GameTrack } from "@/lib/tracks"

class MemoryStorage {
  private values = new Map<string, string>()

  getItem(key: string) {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string) {
    this.values.set(key, value)
  }

  removeItem(key: string) {
    this.values.delete(key)
  }
}

const mockTracks: GameTrack[] = Array.from({ length: 10 }, (_, i) => ({
  source: "youtube",
  uri: `youtube:genre-${i}`,
  videoId: `genre-${i}`,
  name: `Track ${i}`,
  artists: `Artist ${i}`,
  duration_ms: 0,
  albumImage: null,
  preview_url: null,
  genre: "vpop",
  genreEvidence: "allowlist",
  challengeId: `genre-${i}`,
  dailyEligible: true,
  sourceType: "official_audio",
  audioStartSeconds: 0,
  audioFirstManifest: true,
  audioAnalysisStatus: "approved",
}))

describe("genre practice selection", () => {
  it("selects exactly five tracks without duplicates", () => {
    const tracks = selectGenrePracticeTracks("vpop", "run-vpop-1", mockTracks)

    assert.equal(tracks.length, 5)
    assert.equal(new Set(tracks.map((track) => track.uri)).size, 5)
    assert.ok(tracks.every((track) => track.genre === "vpop"))
  })

  it("is stable within a run and rotates on replay", () => {
    const first = selectGenrePracticeTracks("vpop", "run-vpop-1", mockTracks).map((track) => track.uri)
    const refresh = selectGenrePracticeTracks("vpop", "run-vpop-1", mockTracks).map((track) => track.uri)
    const replay = selectGenrePracticeTracks("vpop", "run-vpop-2", mockTracks).map((track) => track.uri)

    assert.deepEqual(refresh, first)
    assert.notDeepEqual(replay, first)
  })

  it("does not select unreviewed audio tracks", () => {
    const unreviewed = mockTracks.map((track) => ({
      ...track,
      audioAnalysisStatus: undefined,
    }))

    assert.throws(
      () => selectGenrePracticeTracks("vpop", "unreviewed-run", unreviewed),
      /approved vpop/i
    )
  })

  it("requires explicit audio-first evidence for a zero start", () => {
    const withoutAudioFirstEvidence = mockTracks.map((track) => ({
      ...track,
      audioFirstManifest: false,
    }))

    assert.throws(
      () => selectGenrePracticeTracks("vpop", "zero-start-run", withoutAudioFirstEvidence),
      /approved vpop/i
    )
  })
})

describe("genre progression", () => {
  it("increments solved streaks and resets only on a failed track", () => {
    const first = updateRunStreak(0, 0, true)
    const second = updateRunStreak(first.currentStreak, first.bestRunStreak, true)
    const failed = updateRunStreak(second.currentStreak, second.bestRunStreak, false)

    assert.deepEqual(first, { currentStreak: 1, bestRunStreak: 1 })
    assert.deepEqual(second, { currentStreak: 2, bestRunStreak: 2 })
    assert.deepEqual(failed, { currentStreak: 0, bestRunStreak: 2 })
  })

  it("increments totals while never reducing best score or streak", () => {
    const initial = completeGenreRunRecord(EMPTY_GENRE_PROGRESS, {
      score: 80,
      bestStreak: 3,
      solved: 4,
    })
    const improved = completeGenreRunRecord(initial, {
      score: 100,
      bestStreak: 5,
      solved: 5,
    })
    const lower = completeGenreRunRecord(improved, {
      score: 40,
      bestStreak: 2,
      solved: 2,
    })

    assert.deepEqual(improved, {
      bestScore: 100,
      bestStreak: 5,
      completedRuns: 2,
      totalSolved: 9,
    })
    assert.deepEqual(lower, {
      bestScore: 100,
      bestStreak: 5,
      completedRuns: 3,
      totalSolved: 11,
    })
  })
})

describe("genre recent-history", () => {
  it("stores recent tracks per genre and keeps the most recent ten", () => {
    const storage = new MemoryStorage()
    const runs = Array.from({ length: 3 }, (_, run) =>
      mockTracks.slice(run * 3, run * 3 + 3)
    )

    for (const tracks of runs) rememberGenreRun(storage, "vpop", tracks)

    const recent = readRecentGenreTrackKeys(storage, "vpop")
    assert.equal(recent.length, 9)
    assert.deepEqual(recent.slice(-3), runs[2].map((track) => track.challengeId))
    assert.deepEqual(readRecentGenreTrackKeys(storage, "rap"), [])
  })
})
