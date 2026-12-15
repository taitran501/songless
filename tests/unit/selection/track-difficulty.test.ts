import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { CURATED_TRACK_DIFFICULTY, EASY_CURATED_TRACK_IDS } from "@/lib/curated-track-difficulty"
import { CURATED_SONG_SEEDS } from "@/lib/curated-song-seeds"
import { selectCalibratedTracks } from "@/lib/calibrated-selection"
import {
  applyEmpiricalCalibration,
  classifyEmpiricalDifficulty,
  getDifficultyBand,
  getOpaqueDifficultyKey,
  getTrackDifficultyKey,
  isRecognitionWindowApproved,
  parseDifficultyManifest,
  summarizeCalibrationAttempts,
  type DifficultyManifest,
  type TrackDifficultyProfile,
} from "@/lib/track-difficulty"
import type { GameTrack } from "@/lib/tracks"

function makeTrack(id: string, artist = `Artist ${id}`): GameTrack {
  return {
    source: "youtube",
    uri: `youtube:${id}`,
    videoId: id,
    name: `Song ${id}`,
    artists: artist,
    duration_ms: 180_000,
    albumImage: null,
    preview_url: null,
    genre: "vpop",
    genreEvidence: "allowlist",
    challengeId: id,
    dailyEligible: true,
    sourceType: "official_audio",
    audioStartSeconds: 4,
    audioAnalysisStatus: "approved",
  }
}

function makeProfile(track: GameTrack, overrides: Partial<TrackDifficultyProfile> = {}) {
  return {
    trackKey: getTrackDifficultyKey(track),
    cohort: "global_mixed" as const,
    audioBand: "medium" as const,
    lyricsBand: "medium" as const,
    calibrationStatus: "editorial" as const,
    observations: 0,
    firstAttemptRate: 0,
    solveByAttempt4Rate: 0,
    failRate: 0,
    medianAttempt: null,
    recognitionWindow: {
      startSeconds: 4,
      hasVocal: true,
      titleLeak: false,
      reason: "Reviewed vocal/melody window.",
    },
    ...overrides,
  }
}

describe("track difficulty calibration", () => {
  it("validates the manifest contract and its stable keys", () => {
    const parsed = parseDifficultyManifest(CURATED_TRACK_DIFFICULTY)
    assert.equal(Object.keys(parsed).length, CURATED_SONG_SEEDS.length)
    assert.throws(
      () => parseDifficultyManifest({ "wrong-key": parsed["vpop-nang-tho"] }),
      /does not match profile trackKey/i
    )
  })

  it("uses challengeId first and an opaque analytics key", () => {
    const track = makeTrack("stable-id")
    assert.equal(getTrackDifficultyKey(track), "stable-id")
    assert.match(getOpaqueDifficultyKey(track), /^difficulty:[0-9a-f]{8}$/)
    assert.doesNotMatch(getOpaqueDifficultyKey(track), /stable-id|Song|Artist/i)
  })

  it("bootstraps the curated anchors as Easy and the rest as Medium", () => {
    assert.ok(EASY_CURATED_TRACK_IDS.length >= 10)
    for (const key of EASY_CURATED_TRACK_IDS) {
      assert.equal(getDifficultyBand(CURATED_TRACK_DIFFICULTY[key], "audio"), "easy")
      assert.equal(getDifficultyBand(CURATED_TRACK_DIFFICULTY[key], "lyrics"), "easy")
    }
    assert.equal(CURATED_TRACK_DIFFICULTY["vpop-nang-tho"].audioBand, "medium")
  })

  it("selects a deterministic Medium pool, prefers fresh tracks and avoids artists", () => {
    const tracks = Array.from({ length: 6 }, (_, index) => makeTrack(`pool-${index + 1}`))
    const profiles: DifficultyManifest = Object.fromEntries(
      tracks.map((track) => [track.challengeId!, makeProfile(track)])
    )
    const first = selectCalibratedTracks({
      tracks,
      mode: "audio",
      genre: "vpop",
      count: 5,
      seed: "same-seed",
      recentTrackKeys: ["pool-1", "pool-2", "pool-3", "pool-4", "pool-5"],
      profiles,
      requireUniqueArtists: true,
    })
    const second = selectCalibratedTracks({
      tracks,
      mode: "audio",
      genre: "vpop",
      count: 5,
      seed: "same-seed",
      recentTrackKeys: ["pool-1", "pool-2", "pool-3", "pool-4", "pool-5"],
      profiles,
      requireUniqueArtists: true,
    })

    assert.deepEqual(first, second)
    assert.equal(first.length, 5)
    assert.equal(new Set(first.map((track) => track.artists)).size, 5)
    assert.ok(first.some((track) => track.challengeId === "pool-6"))
  })

  it("deduplicates a repeated URI before filling the requested pool", () => {
    const tracks = Array.from({ length: 5 }, (_, index) => makeTrack(`unique-${index + 1}`))
    const duplicate = { ...tracks[0], challengeId: "duplicate-metadata" }
    const profiles: DifficultyManifest = Object.fromEntries(
      tracks.map((track) => [track.challengeId!, makeProfile(track)])
    )

    const selected = selectCalibratedTracks({
      tracks: [...tracks, duplicate],
      mode: "audio",
      genre: "vpop",
      count: 5,
      seed: "duplicate-uri",
      profiles,
      requireUniqueArtists: true,
    })

    assert.equal(selected.length, 5)
    assert.equal(new Set(selected.map((track) => track.uri)).size, 5)
  })

  it("fails closed for an unrated or unreviewed track", () => {
    const track = makeTrack("unrated")
    assert.throws(
      () => selectCalibratedTracks({ tracks: [track], mode: "audio", count: 1, seed: "unrated" }),
      /Medium approved audio pool needs 1 tracks/i
    )

    const profile = makeProfile(track, {
      recognitionWindow: {
        startSeconds: 4,
        hasVocal: false,
        titleLeak: false,
        reason: "Instrumental only.",
      },
    })
    assert.equal(isRecognitionWindowApproved(profile), false)
    assert.equal(
      isRecognitionWindowApproved(
        makeProfile(track, {
          recognitionWindow: {
            startSeconds: 4,
            hasVocal: true,
            titleLeak: false,
            reason: "Remix/live source with generic beat.",
          },
        })
      ),
      false
    )
  })

  it("classifies empirical data only after the minimum sample and reports confidence", () => {
    assert.equal(
      classifyEmpiricalDifficulty({
        observations: 29,
        firstAttemptRate: 0.3,
        solveByAttempt4Rate: 0.7,
        failRate: 0.2,
        medianAttempt: 3,
      }),
      "review"
    )

    const events = [
      ...Array.from({ length: 9 }, () => ({ difficultyKey: "opaque", mode: "audio", attempt: 1, stage: 1, result: "solved" })),
      ...Array.from({ length: 12 }, () => ({ difficultyKey: "opaque", mode: "audio", attempt: 3, stage: 3, result: "solved" })),
      ...Array.from({ length: 3 }, () => ({ difficultyKey: "opaque", mode: "audio", attempt: 5, stage: 5, result: "solved" })),
      ...Array.from({ length: 6 }, () => ({ difficultyKey: "opaque", mode: "audio", attempt: 6, stage: 6, result: "failed" })),
    ]
    const [summary] = summarizeCalibrationAttempts(events)
    assert.equal(summary.observations, 30)
    assert.equal(summary.recommendation, "medium")
    assert.equal(summary.medianAttempt, 3)
    assert.ok(summary.firstAttemptInterval.upper <= 1)
  })

  it("promotes only explicit empirical recommendations with enough observations", () => {
    const trackKey = "vpop-nang-tho"
    const original = CURATED_TRACK_DIFFICULTY[trackKey]
    assert.ok(original)
    assert.equal(original.calibrationStatus, "editorial")

    const unchanged = applyEmpiricalCalibration(CURATED_TRACK_DIFFICULTY, [
      {
        trackKey,
        mode: "audio",
        observations: 29,
        firstAttemptRate: 0.3,
        solveByAttempt4Rate: 0.7,
        failRate: 0.2,
        medianAttempt: 3,
        recommendation: "medium",
        calibratedAt: "2026-09-01T00:00:00.000Z",
      },
    ])
    assert.deepEqual(unchanged[trackKey], original)

    const promoted = applyEmpiricalCalibration(CURATED_TRACK_DIFFICULTY, [
      {
        trackKey,
        mode: "audio",
        observations: 30,
        firstAttemptRate: 0.3,
        solveByAttempt4Rate: 0.7,
        failRate: 0.2,
        medianAttempt: 3,
        recommendation: "hard",
        calibratedAt: "2026-09-01T00:00:00.000Z",
      },
    ])
    assert.equal(promoted[trackKey].audioBand, "hard")
    assert.equal(promoted[trackKey].lyricsBand, original.lyricsBand)
    assert.equal(promoted[trackKey].calibrationStatus, "empirical")
    assert.equal(promoted[trackKey].observations, 30)

    const ignoredReview = applyEmpiricalCalibration(promoted, [
      {
        trackKey,
        mode: "lyrics",
        observations: 40,
        firstAttemptRate: 0.3,
        solveByAttempt4Rate: 0.7,
        failRate: 0.2,
        medianAttempt: 3,
        recommendation: "review",
        calibratedAt: "2026-09-01T00:00:00.000Z",
      },
    ])
    assert.equal(ignoredReview[trackKey].lyricsBand, original.lyricsBand)
  })
})
