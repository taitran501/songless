import { z } from "zod"
import type { GameTrack, GameMode } from "@/lib/tracks"

export const DIFFICULTY_COHORT = "global_mixed" as const
export const EMPIRICAL_MIN_OBSERVATIONS = 30

export type DifficultyBand = "easy" | "medium" | "hard" | "unrated"
export type CalibrationStatus = "editorial" | "empirical" | "unrated"
export type DifficultyMode = Extract<GameMode, "audio" | "lyrics">

export interface RecognitionWindowReview {
  startSeconds: number
  hasVocal: boolean
  titleLeak: boolean
  reason: string
}

export interface TrackDifficultyProfile {
  trackKey: string
  cohort: typeof DIFFICULTY_COHORT
  audioBand: DifficultyBand
  lyricsBand: DifficultyBand
  calibrationStatus: CalibrationStatus
  observations: number
  firstAttemptRate: number
  solveByAttempt4Rate: number
  failRate: number
  medianAttempt: number | null
  recognitionWindow?: RecognitionWindowReview
  calibratedAt?: string
}

export type DifficultyManifest = Readonly<Record<string, TrackDifficultyProfile>>

export const recognitionWindowSchema = z.object({
  startSeconds: z.number().finite().nonnegative(),
  hasVocal: z.boolean(),
  titleLeak: z.boolean(),
  reason: z.string().min(1),
}).strict()

export const trackDifficultyProfileSchema = z.object({
  trackKey: z.string().min(1),
  cohort: z.literal(DIFFICULTY_COHORT),
  audioBand: z.enum(["easy", "medium", "hard", "unrated"]),
  lyricsBand: z.enum(["easy", "medium", "hard", "unrated"]),
  calibrationStatus: z.enum(["editorial", "empirical", "unrated"]),
  observations: z.number().int().nonnegative(),
  firstAttemptRate: z.number().finite().min(0).max(1),
  solveByAttempt4Rate: z.number().finite().min(0).max(1),
  failRate: z.number().finite().min(0).max(1),
  medianAttempt: z.number().finite().min(1).max(6).nullable(),
  recognitionWindow: recognitionWindowSchema.optional(),
  calibratedAt: z.string().datetime().optional(),
}).strict()

export function parseDifficultyManifest(raw: unknown): DifficultyManifest {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Difficulty manifest must be an object.")
  }
  const parsed: Record<string, TrackDifficultyProfile> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const profile = trackDifficultyProfileSchema.parse(value)
    if (profile.trackKey !== key) {
      throw new Error(`Difficulty manifest key ${key} does not match profile trackKey.`)
    }
    parsed[key] = profile
  }
  return parsed
}

export const calibrationAttemptSchema = z.object({
  difficultyKey: z.string().min(1),
  mode: z.enum(["audio", "lyrics"]),
  attempt: z.number().int().min(1).max(6),
  stage: z.number().int().min(1).max(6),
  result: z.enum(["solved", "failed", "skipped", "revealed"]),
})

export type CalibrationAttempt = z.infer<typeof calibrationAttemptSchema>

export interface CalibrationSummary {
  difficultyKey: string
  mode: DifficultyMode
  observations: number
  firstAttemptRate: number
  solveByAttempt4Rate: number
  failRate: number
  medianAttempt: number | null
  firstAttemptInterval: ConfidenceInterval
  solveByAttempt4Interval: ConfidenceInterval
  failInterval: ConfidenceInterval
  recommendation: DifficultyBand | "review"
}

/**
 * A curator-approved empirical update for one track and one gameplay mode.
 *
 * Updates are intentionally separate from the static manifest so that a
 * report can be reviewed before empirical labels are promoted. The runtime
 * never applies these values implicitly.
 */
export interface EmpiricalCalibrationUpdate {
  trackKey: string
  mode: DifficultyMode
  observations: number
  firstAttemptRate: number
  solveByAttempt4Rate: number
  failRate: number
  medianAttempt: number | null
  recommendation: Exclude<DifficultyBand, "unrated"> | "review"
  calibratedAt: string
}

export interface ConfidenceInterval {
  lower: number
  upper: number
}

function normalizeTrackKey(value: string) {
  return value.trim()
}

/** Stable identifier shared by curated manifests, runtime events and reports. */
export function getTrackDifficultyKey(
  track: Pick<GameTrack, "challengeId" | "uri" | "videoId">
) {
  const challengeId = typeof track.challengeId === "string" ? track.challengeId.trim() : ""
  if (challengeId) return challengeId

  const videoId = typeof track.videoId === "string" ? track.videoId.trim() : ""
  if (videoId) return `youtube:${videoId}`

  return normalizeTrackKey(track.uri)
}

/** A metadata-safe analytics key that cannot be read as a title or artist. */
export function getOpaqueDifficultyKey(
  track: Pick<GameTrack, "challengeId" | "uri" | "videoId">
) {
  const value = getTrackDifficultyKey(track)
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `difficulty:${(hash >>> 0).toString(16).padStart(8, "0")}`
}

export function getDifficultyProfile(
  track: Pick<GameTrack, "challengeId" | "uri" | "videoId">,
  manifest: DifficultyManifest
) {
  const stableKey = getTrackDifficultyKey(track)
  const direct = manifest[stableKey]
  if (direct) return direct

  // Live-resolved tracks carry a per-date challengeId. A reviewed YouTube
  // source may instead be keyed by its stable video id in the manifest.
  const videoId = typeof track.videoId === "string" ? track.videoId.trim() : ""
  return videoId ? manifest[`youtube:${videoId}`] : undefined
}

export function getDifficultyBand(
  profile: TrackDifficultyProfile | undefined,
  mode: DifficultyMode
): DifficultyBand {
  if (!profile) return "unrated"
  return mode === "audio" ? profile.audioBand : profile.lyricsBand
}

export function isRecognitionWindowApproved(
  profile: TrackDifficultyProfile | undefined
) {
  const review = profile?.recognitionWindow
  const reason = review?.reason.toLowerCase() ?? ""
  const disallowedReason = /silence|noise|generic\s+beat|remix|live|cover|karaoke|slowed|nightcore|mashup|nonstop|reaction|instrumental/.test(reason)
  return Boolean(
    review &&
      Number.isFinite(review.startSeconds) &&
      review.startSeconds >= 0 &&
      review.hasVocal &&
      !review.titleLeak &&
      !disallowedReason &&
      review.reason.trim().length > 0
  )
}

export function isCalibratedMedium(
  track: Pick<GameTrack, "challengeId" | "uri" | "videoId">,
  mode: DifficultyMode,
  manifest: DifficultyManifest
) {
  const profile = getDifficultyProfile(track, manifest)
  return (
    profile?.calibrationStatus !== "unrated" &&
    getDifficultyBand(profile, mode) === "medium" &&
    isRecognitionWindowApproved(profile)
  )
}

function clampRate(value: number) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
}

function wilsonInterval(successes: number, observations: number): ConfidenceInterval {
  if (observations <= 0) return { lower: 0, upper: 0 }
  const z = 1.96
  const p = successes / observations
  const denominator = 1 + (z * z) / observations
  const centre = (p + (z * z) / (2 * observations)) / denominator
  const spread =
    (z / denominator) *
    Math.sqrt((p * (1 - p)) / observations + (z * z) / (4 * observations * observations))
  return {
    lower: Math.max(0, centre - spread),
    upper: Math.min(1, centre + spread),
  }
}

function median(values: number[]) {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}

/**
 * Aggregates terminal calibration events without retaining song metadata.
 * A skipped/revealed track is treated as a failed recognition outcome.
 */
export function summarizeCalibrationAttempts(events: readonly unknown[]): CalibrationSummary[] {
  const grouped = new Map<string, CalibrationAttempt[]>()
  for (const event of events) {
    const parsed = calibrationAttemptSchema.safeParse(event)
    if (!parsed.success) continue
    const key = `${parsed.data.difficultyKey}\u0000${parsed.data.mode}`
    const current = grouped.get(key) ?? []
    current.push(parsed.data)
    grouped.set(key, current)
  }

  return [...grouped.entries()]
    .map(([key, observations]) => {
      const separator = key.indexOf("\u0000")
      const difficultyKey = key.slice(0, separator)
      const mode = key.slice(separator + 1) as DifficultyMode
      const solved = observations.filter((event) => event.result === "solved")
      const failures = observations.filter((event) => event.result !== "solved")
      const attempts = observations.map((event) => event.attempt)
      const firstAttemptSuccesses = solved.filter((event) => event.attempt === 1).length
      const solveByFourSuccesses = solved.filter((event) => event.attempt <= 4).length
      const firstAttemptRate = firstAttemptSuccesses / observations.length
      const solveByAttempt4Rate = solveByFourSuccesses / observations.length
      const failRate = failures.length / observations.length

      return {
        difficultyKey,
        mode,
        observations: observations.length,
        firstAttemptRate,
        solveByAttempt4Rate,
        failRate,
        medianAttempt: median(attempts),
        firstAttemptInterval: wilsonInterval(firstAttemptSuccesses, observations.length),
        solveByAttempt4Interval: wilsonInterval(solveByFourSuccesses, observations.length),
        failInterval: wilsonInterval(failures.length, observations.length),
        recommendation: classifyEmpiricalDifficulty({
          observations: observations.length,
          firstAttemptRate,
          solveByAttempt4Rate,
          failRate,
          medianAttempt: median(attempts),
        }),
      }
    })
    .sort((left, right) =>
      `${left.difficultyKey}:${left.mode}`.localeCompare(`${right.difficultyKey}:${right.mode}`)
    )
}

export function classifyEmpiricalDifficulty(input: {
  observations: number
  firstAttemptRate: number
  solveByAttempt4Rate: number
  failRate: number
  medianAttempt: number | null
}): DifficultyBand | "review" {
  if (input.observations < EMPIRICAL_MIN_OBSERVATIONS) return "review"

  const firstAttemptRate = clampRate(input.firstAttemptRate)
  const solveByAttempt4Rate = clampRate(input.solveByAttempt4Rate)
  const failRate = clampRate(input.failRate)

  if (firstAttemptRate > 0.55 || (input.medianAttempt !== null && input.medianAttempt <= 2)) {
    return "easy"
  }
  if (failRate > 0.25 || solveByAttempt4Rate < 0.55) return "hard"

  const medium =
    firstAttemptRate >= 0.2 &&
    firstAttemptRate <= 0.45 &&
    solveByAttempt4Rate >= 0.55 &&
    solveByAttempt4Rate <= 0.8 &&
    failRate >= 0.1 &&
    failRate <= 0.25 &&
    input.medianAttempt !== null &&
    input.medianAttempt >= 3 &&
    input.medianAttempt <= 4

  return medium ? "medium" : "review"
}

const empiricalCalibrationUpdateSchema = z.object({
  trackKey: z.string().min(1),
  mode: z.enum(["audio", "lyrics"]),
  observations: z.number().int().nonnegative(),
  firstAttemptRate: z.number().finite().min(0).max(1),
  solveByAttempt4Rate: z.number().finite().min(0).max(1),
  failRate: z.number().finite().min(0).max(1),
  medianAttempt: z.number().finite().min(1).max(6).nullable(),
  recommendation: z.enum(["easy", "medium", "hard", "unrated", "review"]),
  calibratedAt: z.string().datetime(),
}).strict()

/**
 * Applies only reviewed, publishable empirical recommendations. Updates with
 * fewer than the minimum observations, a grey-zone recommendation, or an
 * unknown track are ignored so a partial report cannot weaken the catalog.
 *
 * The manifest schema stores one set of aggregate metrics alongside the two
 * mode bands. When both mode updates are supplied, the last accepted update
 * owns those aggregate metrics while each mode's band remains independent.
 */
export function applyEmpiricalCalibration(
  manifest: DifficultyManifest,
  updates: readonly unknown[]
): DifficultyManifest {
  const next: Record<string, TrackDifficultyProfile> = { ...manifest }

  for (const rawUpdate of updates) {
    const parsed = empiricalCalibrationUpdateSchema.safeParse(rawUpdate)
    if (!parsed.success) continue

    const update = parsed.data
    if (
      update.observations < EMPIRICAL_MIN_OBSERVATIONS ||
      update.recommendation === "review" ||
      update.recommendation === "unrated"
    ) {
      continue
    }

    const current = next[update.trackKey]
    if (!current) continue

    const bandKey = update.mode === "audio" ? "audioBand" : "lyricsBand"
    next[update.trackKey] = {
      ...current,
      [bandKey]: update.recommendation,
      calibrationStatus: "empirical",
      observations: update.observations,
      firstAttemptRate: update.firstAttemptRate,
      solveByAttempt4Rate: update.solveByAttempt4Rate,
      failRate: update.failRate,
      medianAttempt: update.medianAttempt,
      calibratedAt: update.calibratedAt,
    }
  }

  return parseDifficultyManifest(next)
}
