import { published, usePublished } from "@/features/catalog/published"
import { CURATED_SONG_SEEDS } from "@/lib/curated-song-seeds"
import { CURATED_TRACK_ANALYSIS } from "@/lib/curated-track-analysis"
import {
  parseDifficultyManifest,
  type DifficultyManifest,
  type TrackDifficultyProfile,
} from "@/lib/track-difficulty"

/**
 * Bootstrap editorial labels. They are deliberately conservative: the most
 * globally recognisable hooks stay out of the calibrated Medium pool until
 * actual response data demonstrates otherwise.
 */
const EASY_AUDIO_ANCHORS = new Set([
  "usuk-blinding-lights",
  "usuk-shape-of-you",
  "usuk-hello",
  "usuk-bad-guy",
  "usuk-blank-space",
  "vpop-see-tinh",
  "vpop-hay-trao-cho-anh",
  "vpop-co-chac-yeu-la-day",
  "vpop-noi-nay-co-anh",
  "rap-gods-plan",
])

function buildProfile(id: string): TrackDifficultyProfile | null {
  const analysis = CURATED_TRACK_ANALYSIS[id]
  if (!analysis) return null

  const startSeconds = analysis.manualAudioStartSeconds ?? analysis.detectedAudioStartSeconds
  if (typeof startSeconds !== "number" || !Number.isFinite(startSeconds) || startSeconds < 0) {
    return null
  }

  const band = EASY_AUDIO_ANCHORS.has(id) ? "easy" : "medium"
  return {
    trackKey: id,
    cohort: "global_mixed",
    audioBand: band,
    lyricsBand: band,
    calibrationStatus: "editorial",
    observations: 0,
    firstAttemptRate: 0,
    solveByAttempt4Rate: 0,
    failRate: 0,
    medianAttempt: null,
    recognitionWindow: {
      startSeconds,
      hasVocal: true,
      titleLeak: false,
      reason: "Editorially reviewed vocal and melodic recognition window.",
    },
    calibratedAt: analysis.analyzedAt,
  }
}

export const CURATED_TRACK_DIFFICULTY: DifficultyManifest = Object.freeze(
  parseDifficultyManifest(
    Object.fromEntries(
      usePublished
        ? published.map((t) => [t.id, t.difficulty])
        : CURATED_SONG_SEEDS.map((seed) => [seed.id, buildProfile(seed.id)] as const).filter(
            (entry): entry is readonly [string, TrackDifficultyProfile] => entry[1] !== null
          )
    )
  )
)

export const EASY_CURATED_TRACK_IDS = [...EASY_AUDIO_ANCHORS]

export function getCuratedDifficultyProfile(trackKey: string) {
  return CURATED_TRACK_DIFFICULTY[trackKey]
}
