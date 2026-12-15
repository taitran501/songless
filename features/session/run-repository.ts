import { z } from "zod"
import {
  gameSessionSchema,
  getGameStateStorageKey,
  GAME_SESSION_STORAGE_KEY,
  readGameSession,
  type GameSessionMeta,
} from "@/lib/game-session"
import { getTrackResultId, parseSavedGameState, savedGameStateSchema } from "@/lib/game-state"
import { normalizeTracks, type GameTrack } from "@/lib/tracks"
import { initialState, type GameState } from "@/features/game/domain/game-engine"
import { hasVolatileData } from "@/infrastructure/storage/browser"

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">
export const ACTIVE_RUN_KEY = "songless_active_run_v3"
const schema = z.object({
  version: z.literal(3),
  session: gameSessionSchema,
  revision: z.number().int().nonnegative(),
  state: savedGameStateSchema.extend({ phase: z.enum(["playing", "revealing", "completed"]) }),
  tracks: z.array(z.unknown()).min(1),
  updatedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
  progressRecorded: z.boolean(),
  rules: z.literal("six-stage-v1"),
})
export type RunSnapshot = Omit<z.infer<typeof schema>, "tracks"> & { tracks: GameTrack[] }

function validate(run: RunSnapshot) {
  const { tracks, state, session } = run
  const ids = tracks.map(getTrackResultId)
  const completed = state.phase === "completed"
  if (
    (session.kind === "lyrics") !== (session.playbackMode === "lyrics") ||
    ids.length !== new Set(ids).size ||
    state.currentIndex >= tracks.length ||
    state.trackResults.length !== state.currentIndex + Number(state.phase !== "playing") ||
    state.trackResults.some((result, index) => result.trackId !== ids[index]) ||
    (completed && state.currentIndex !== tracks.length - 1) ||
    (session.status === "completed") !== completed ||
    (run.progressRecorded && !completed)
  )
    return null
  return run
}

function decode(raw: string) {
  try {
    const data = schema.parse(JSON.parse(raw))
    const tracks = normalizeTracks(data.tracks)
    if (tracks.length === data.tracks.length) return validate({ ...data, tracks })
  } catch {
    /* Never fall through to an unrelated legacy run. */
  }
  return null
}

function persist(storage: Store, run: RunSnapshot) {
  const raw = JSON.stringify(run)
  if (!decode(raw)) throw new Error("Invalid game snapshot")
  storage.setItem(ACTIVE_RUN_KEY, raw)
  // Optional downgrade bridge for a staged rollout. v3 remains authoritative.
  if (
    process.env.NEXT_PUBLIC_LEGACY_RUN_MIRROR === "1" &&
    !run.tracks.some((t) => t.source === "clip")
  ) {
    const { session, state, tracks } = run
    storage.setItem("game_tracks", JSON.stringify(tracks))
    storage.setItem(getGameStateStorageKey(session), JSON.stringify(state))
    const key = "songless_modal_" + session.runId
    const result = state.trackResults[state.currentIndex]
    if (state.phase === "revealing" && result) {
      storage.setItem(
        key,
        JSON.stringify({
          correct: result.status === "solved",
          trackId: result.trackId,
          trackIndex: state.currentIndex,
          guesses: state.guesses,
          pointsEarned: result.points,
        })
      )
    } else storage.removeItem(key)
    storage.setItem(GAME_SESSION_STORAGE_KEY, JSON.stringify(session))
  }
  return run
}

export function startRun(
  storage: Store,
  session: GameSessionMeta,
  tracks: GameTrack[],
  state = initialState
) {
  return persist(storage, {
    version: 3,
    session,
    tracks,
    revision: 0,
    state,
    rules: "six-stage-v1",
    updatedAt: new Date().toISOString(),
    progressRecorded: session.status === "completed",
  })
}

export function saveRun(
  storage: Store,
  run: RunSnapshot,
  state: GameState,
  progressRecorded = false
) {
  const current = decode(storage.getItem(ACTIVE_RUN_KEY) ?? "")
  if (current?.session.runId !== run.session.runId || current.revision !== run.revision) return null
  return persist(storage, {
    ...run,
    state,
    revision: run.revision + 1,
    updatedAt: new Date().toISOString(),
    ...(state.phase === "completed"
      ? { completedAt: run.completedAt ?? new Date().toISOString() }
      : {}),
    progressRecorded,
    session: { ...run.session, status: state.phase === "completed" ? "completed" : "active" },
  })
}

function removeLegacy(storage: Store, session: GameSessionMeta) {
  for (const key of [
    GAME_SESSION_STORAGE_KEY,
    "game_tracks",
    "full_playlist_tracks",
    "songless_game_mode",
    "songless_daily_date",
    "current_playlist_id",
    getGameStateStorageKey(session),
    "songless_state_" + session.id,
    "songless_modal_" + session.runId,
  ])
    storage.removeItem(key)
}

export function loadRun(storage: Store): RunSnapshot | null {
  const raw = storage.getItem(ACTIVE_RUN_KEY)
  if (raw !== null) return decode(raw)
  // Stage the old mutating v1 reader in memory until v3 has round-tripped.
  const changes = new Map<string, string | null>()
  const staged: Store = {
    getItem: (key) => (changes.has(key) ? (changes.get(key) ?? null) : storage.getItem(key)),
    setItem: (key, value) => {
      changes.set(key, value)
    },
    removeItem: (key) => {
      changes.set(key, null)
    },
  }
  const session = readGameSession(staged)
  if (!session) return null
  const saved = staged.getItem(getGameStateStorageKey(session))
  let tracks: GameTrack[]
  try {
    const data = JSON.parse(staged.getItem("game_tracks") ?? "[]")
    tracks = normalizeTracks(data)
    if (tracks.length !== data.length || !tracks.length) return null
  } catch {
    return null
  }
  const state =
    saved === null
      ? initialState
      : parseSavedGameState(saved, tracks.length, tracks.map(getTrackResultId))
  if (!state) return null
  const phase =
    session.status === "completed"
      ? "completed"
      : state.trackResults.length > state.currentIndex
        ? "revealing"
        : "playing"
  const run: RunSnapshot = {
    version: 3,
    session,
    tracks,
    state: { ...state, phase },
    revision: 0,
    updatedAt: new Date().toISOString(),
    progressRecorded: phase === "completed",
    rules: "six-stage-v1",
  }
  if (!validate(run)) return null
  persist(storage, run)
  const verified = decode(storage.getItem(ACTIVE_RUN_KEY) ?? "")
  if (verified && !hasVolatileData() && process.env.NEXT_PUBLIC_LEGACY_RUN_MIRROR !== "1")
    removeLegacy(storage, session)
  return verified
}

export function discardRun(storage: Store, runId: string) {
  const current = loadRun(storage)
  if (current?.session.runId !== runId) return
  removeLegacy(storage, current.session)
  storage.removeItem(ACTIVE_RUN_KEY)
}
