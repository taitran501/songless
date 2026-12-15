import { z } from "zod"
import { CURATED_TRACKS } from "@/lib/curated-tracks"
import { CURATED_TRACK_DIFFICULTY } from "@/lib/curated-track-difficulty"
import { selectCalibratedTracks, shuffleTracks } from "@/lib/calibrated-selection"
import {
  getTrackDifficultyKey,
  type DifficultyManifest,
  type TrackDifficultyProfile,
} from "@/lib/track-difficulty"
import type { GameTrack, TrackGenre } from "@/lib/tracks"

export const GENRE_PROGRESS_STORAGE_KEY = "songless_genre_progress_v1"
export const GENRE_RECENT_STORAGE_KEY = "songless_genre_recent_v1"
const MAX_RECENT_GENRE_TRACKS = 256

const genreProgressRecordSchema = z.object({
  bestStreak: z.number().int().nonnegative(),
  bestScore: z.number().int().nonnegative(),
  completedRuns: z.number().int().nonnegative(),
  lastRunId: z.string().optional(),
  totalSolved: z.number().int().nonnegative(),
})

const genreProgressStoreSchema = z.record(genreProgressRecordSchema)
export type GenreProgressRecord = z.infer<typeof genreProgressRecordSchema>

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

export const EMPTY_GENRE_PROGRESS: GenreProgressRecord = {
  bestStreak: 0,
  bestScore: 0,
  completedRuns: 0,
  totalSolved: 0,
}

function buildCompatibilityManifest(tracks: readonly GameTrack[]): DifficultyManifest {
  return Object.fromEntries(
    tracks.map((track) => {
      const trackKey = getTrackDifficultyKey(track)
      const startSeconds = track.audioStartSeconds ?? 0
      const profile: TrackDifficultyProfile = {
        trackKey,
        cohort: "global_mixed",
        audioBand: "medium",
        lyricsBand: "medium",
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
          reason: "Explicit test or imported pool compatibility profile.",
        },
      }
      return [trackKey, profile]
    })
  )
}

export function selectGenrePracticeTracks(
  genre: TrackGenre,
  runId: string,
  tracks: GameTrack[] = CURATED_TRACKS,
  options: { recentTrackKeys?: readonly string[]; profiles?: DifficultyManifest } = {}
) {
  const profiles =
    options.profiles ??
    (tracks === CURATED_TRACKS ? CURATED_TRACK_DIFFICULTY : buildCompatibilityManifest(tracks))
  const selected = selectCalibratedTracks({
    tracks,
    mode: "audio",
    genre,
    count: 5,
    seed: `${genre}:${runId}`,
    recentTrackKeys: options.recentTrackKeys,
    profiles,
    requireUniqueArtists: true,
  })
  return shuffleTracks(selected, runId + ":practice-order")
}

type GenreRecentStore = Partial<Record<TrackGenre, string[]>>

function readGenreRecentStore(storage: StorageLike): GenreRecentStore {
  const raw = storage.getItem(GENRE_RECENT_STORAGE_KEY)
  if (!raw) return {}

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid")
    const entries = Object.entries(parsed as Record<string, unknown>).filter(
      ([genre, value]) =>
        ["vpop", "usuk", "rap"].includes(genre) &&
        Array.isArray(value) &&
        value.every((trackKey) => typeof trackKey === "string" && trackKey.length > 0)
    )
    return Object.fromEntries(
      entries.map(([genre, value]) => [genre, (value as string[]).slice(-MAX_RECENT_GENRE_TRACKS)])
    ) as GenreRecentStore
  } catch {
    storage.removeItem(GENRE_RECENT_STORAGE_KEY)
    return {}
  }
}

export function readRecentGenreTrackKeys(storage: StorageLike, genre: TrackGenre) {
  return readGenreRecentStore(storage)[genre] ?? []
}

export function rememberGenreRun(
  storage: StorageLike,
  genre: TrackGenre,
  tracks: readonly GameTrack[]
) {
  const selectedKeys = tracks.map(getTrackDifficultyKey)
  const selected = new Set(selectedKeys)
  const previous = readRecentGenreTrackKeys(storage, genre).filter((key) => !selected.has(key))
  const next = [...previous, ...selectedKeys].slice(-MAX_RECENT_GENRE_TRACKS)
  const store = readGenreRecentStore(storage)
  store[genre] = next
  storage.setItem(GENRE_RECENT_STORAGE_KEY, JSON.stringify(store))
  return next
}

export function getGenreProgressKey(genre: TrackGenre) {
  return `audio:${genre}`
}

function readProgressStore(storage: StorageLike) {
  const raw = storage.getItem(GENRE_PROGRESS_STORAGE_KEY)
  if (!raw) return {}

  try {
    const parsed = genreProgressStoreSchema.safeParse(JSON.parse(raw))
    if (parsed.success) return parsed.data
  } catch {
    // Corrupt JSON is cleared below.
  }
  storage.removeItem(GENRE_PROGRESS_STORAGE_KEY)
  return {}
}

export function readGenreProgress(storage: StorageLike, genre: TrackGenre) {
  return readProgressStore(storage)[getGenreProgressKey(genre)] ?? EMPTY_GENRE_PROGRESS
}

export function completeGenreRunRecord(
  current: GenreProgressRecord,
  result: { score: number; bestStreak: number; solved: number }
): GenreProgressRecord {
  return {
    bestScore: Math.max(current.bestScore, result.score),
    bestStreak: Math.max(current.bestStreak, result.bestStreak),
    completedRuns: current.completedRuns + 1,
    totalSolved: current.totalSolved + result.solved,
  }
}

export function completeGenreRun(
  storage: StorageLike,
  genre: TrackGenre,
  result: { score: number; bestStreak: number; solved: number; runId?: string }
) {
  const store = readProgressStore(storage)
  const key = getGenreProgressKey(genre)
  if (result.runId && store[key]?.lastRunId === result.runId) return store[key]
  const nextRecord = completeGenreRunRecord(store[key] ?? EMPTY_GENRE_PROGRESS, result)
  if (result.runId) nextRecord.lastRunId = result.runId
  storage.setItem(GENRE_PROGRESS_STORAGE_KEY, JSON.stringify({ ...store, [key]: nextRecord }))
  return nextRecord
}

export function updateRunStreak(current: number, best: number, solved: boolean) {
  if (!solved) return { currentStreak: 0, bestRunStreak: best }
  const currentStreak = current + 1
  return { currentStreak, bestRunStreak: Math.max(best, currentStreak) }
}
