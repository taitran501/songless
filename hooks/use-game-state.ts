"use client"

import { useEffect, useReducer, useRef } from "react"
import { initialState, RULES, transition, type GameEvent } from "@/features/game/domain/game-engine"
import { recordProgress } from "@/features/game/application/complete-run"
import {
  ACTIVE_RUN_KEY,
  loadRun,
  saveRun,
  startRun,
  discardRun,
  type RunSnapshot,
} from "@/features/session/run-repository"
import { browserStorage as storage } from "@/infrastructure/storage/browser"
import type { GameSessionMeta } from "@/lib/game-session"
import type { GameTrack } from "@/lib/tracks"

const emptyTracks: GameTrack[] = []
type Snapshot = RunSnapshot | null | undefined
export function useGameState() {
  const [run, render] = useReducer((_previous: Snapshot, next: Snapshot) => next, undefined)
  const active = useRef<Snapshot>(undefined)
  const update = (next: Snapshot) => {
    active.current = next
    render(next)
  }
  useEffect(() => {
    function hydrate() {
      const saved = loadRun(storage)
      update(saved && recordProgress(storage, saved))
    }
    hydrate()
    const refresh = (event: StorageEvent) => {
      if (!event.key || event.key === ACTIVE_RUN_KEY) hydrate()
    }
    window.addEventListener("storage", refresh)
    return () => window.removeEventListener("storage", refresh)
  }, [])

  function dispatch(event: GameEvent) {
    if (!run || run !== active.current) return null
    const state = transition(run.state, event, run.tracks)
    if (state === run.state) return null
    const saved = saveRun(storage, run, state)
    if (!saved) {
      update(loadRun(storage))
      return null
    }
    update(recordProgress(storage, saved))
    return state
  }
  function replaceDiscoveryTrack(track: GameTrack) {
    if (
      !run ||
      run !== active.current ||
      run.session.kind !== "discovery" ||
      run.state.phase !== "playing" ||
      track.genre !== run.session.genre
    )
      return
    const tracks = run.tracks.slice()
    tracks[run.state.currentIndex] = track
    const saved = saveRun(
      storage,
      { ...run, tracks },
      { ...run.state, currentStage: 0, guesses: [] }
    )
    update(saved ?? loadRun(storage))
  }
  function replay(session: GameSessionMeta, tracks: GameTrack[]) {
    update(startRun(storage, session, tracks))
  }
  return {
    ...(run?.state ?? initialState),
    ...RULES,
    tracks: run?.tracks ?? emptyTracks,
    session: run?.session ?? null,
    isLoading: run === undefined,
    dispatch,
    replaceDiscoveryTrack,
    replay,
    discard: () => {
      if (run) discardRun(storage, run.session.runId)
    },
  }
}
