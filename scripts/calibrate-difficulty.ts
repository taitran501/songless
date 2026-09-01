import fs from "node:fs"
import path from "node:path"
import { CURATED_SONG_SEEDS } from "@/lib/curated-song-seeds"
import { CURATED_TRACK_DIFFICULTY } from "@/lib/curated-track-difficulty"
import {
  getOpaqueDifficultyKey,
  summarizeCalibrationAttempts,
} from "@/lib/track-difficulty"

function readEvents() {
  const configuredPath = process.env.TRACK_CALIBRATION_EVENTS_FILE
  const candidatePath = configuredPath
    ? path.resolve(configuredPath)
    : path.resolve("data", "track-calibration-events.json")

  if (!fs.existsSync(candidatePath)) return { events: [] as unknown[], source: "none" }

  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(candidatePath, "utf8"))
    return {
      events: Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { events?: unknown[] }).events)
          ? (parsed as { events: unknown[] }).events
          : [],
      source: candidatePath,
    }
  } catch (error) {
    throw new Error(`Could not parse calibration events at ${candidatePath}: ${String(error)}`)
  }
}

function buildOpaqueGenreMap() {
  return new Map(
    CURATED_SONG_SEEDS.map((seed) => [
      getOpaqueDifficultyKey({ challengeId: seed.id, uri: `youtube:${seed.videoId}`, videoId: seed.videoId }),
      seed.genre,
    ])
  )
}

const { events, source } = readEvents()
const summaries = summarizeCalibrationAttempts(events)
const opaqueGenreMap = buildOpaqueGenreMap()

const bootstrap = CURATED_SONG_SEEDS.flatMap((seed) => {
  const profile = CURATED_TRACK_DIFFICULTY[seed.id]
  if (!profile) return []
  return [
    {
      difficultyKey: getOpaqueDifficultyKey({
        challengeId: seed.id,
        uri: `youtube:${seed.videoId}`,
        videoId: seed.videoId,
      }),
      genre: seed.genre,
      mode: "audio",
      editorialBand: profile.audioBand,
      observations: profile.observations,
      firstAttemptRate: profile.firstAttemptRate,
      solveByAttempt4Rate: profile.solveByAttempt4Rate,
      failRate: profile.failRate,
      medianAttempt: profile.medianAttempt,
      firstAttemptInterval: { lower: 0, upper: 0 },
      solveByAttempt4Interval: { lower: 0, upper: 0 },
      failInterval: { lower: 0, upper: 0 },
      recommendation: "review",
    },
    {
      difficultyKey: getOpaqueDifficultyKey({
        challengeId: seed.id,
        uri: `youtube:${seed.videoId}`,
        videoId: seed.videoId,
      }),
      genre: seed.genre,
      mode: "lyrics",
      editorialBand: profile.lyricsBand,
      observations: profile.observations,
      firstAttemptRate: profile.firstAttemptRate,
      solveByAttempt4Rate: profile.solveByAttempt4Rate,
      failRate: profile.failRate,
      medianAttempt: profile.medianAttempt,
      firstAttemptInterval: { lower: 0, upper: 0 },
      solveByAttempt4Interval: { lower: 0, upper: 0 },
      failInterval: { lower: 0, upper: 0 },
      recommendation: "review",
    },
  ]
})

const report = summaries.length > 0
  ? summaries.map((summary) => ({
      ...summary,
      genre: opaqueGenreMap.get(summary.difficultyKey) ?? "unknown",
    }))
  : bootstrap

const output = {
  source,
  privacy: "Only opaque difficulty keys are reported; no title, artist, URL, lyrics, or guesses.",
  minimumObservationsForEmpiricalBand: 30,
  report,
}

process.stdout.write(`${JSON.stringify(output, null, 2)}\n`)
