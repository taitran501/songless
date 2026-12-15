import test from "node:test"
import assert from "node:assert/strict"
import { transition, initialState } from "@/features/game/domain/game-engine"
import { ACTIVE_RUN_KEY, loadRun, saveRun, startRun } from "@/features/session/run-repository"
import { recordProgress } from "@/features/game/application/complete-run"
import { createGameSession, writeGameSession, getGameStateStorageKey } from "@/lib/game-session"
import { readGenreProgress } from "@/lib/genre-progress"
import { CURATED_TRACKS } from "@/lib/curated-tracks"
import { readResumableGameSession } from "@/lib/resumable-session"

function memory() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
    removeItem: (key: string) => {
      data.delete(key)
    },
  }
}
const tracks = CURATED_TRACKS.slice(0, 2)
const session = createGameSession({
  kind: "genre",
  genre: "usuk",
  id: "test",
  playbackMode: "audio",
})
const submit = { type: "SUBMIT_GUESS", input: { guess: tracks[0].name } } as const
const next = { type: "NEXT_TRACK" } as const
const reveal = transition(initialState, submit, tracks)

test("only legal phase changes can award points or advance", () => {
  assert.equal(transition(initialState, next, tracks), initialState)
  assert.equal(transition(reveal, submit, tracks), reveal)
  let state = transition(reveal, next, tracks)
  for (let i = 0; i < 6; i++) state = transition(state, { type: "SKIP" }, tracks)
  assert.equal(state.phase, "revealing")
  assert.equal(state.score, 100)
  assert.equal(state.currentStreak, 0)
  const completed = transition(state, next, tracks)
  assert.equal(transition(completed, submit, tracks), completed)
})

test("v2 migration rejects mismatched tracks without deleting original state", () => {
  const storage = memory()
  writeGameSession(storage, session)
  storage.setItem("game_tracks", JSON.stringify([...tracks].reverse()))
  storage.setItem(getGameStateStorageKey(session), JSON.stringify(reveal))
  assert.equal(loadRun(storage), null)
  assert.ok(storage.getItem(getGameStateStorageKey(session)))
  storage.setItem("game_tracks", JSON.stringify(tracks))
  assert.equal(loadRun(storage)?.state.phase, "revealing")
  assert.equal(storage.getItem(getGameStateStorageKey(session)), null)
  storage.setItem("game_tracks", JSON.stringify([...tracks].reverse()))
  assert.equal(loadRun(storage)?.tracks[0].name, tracks[0].name)
})

test("resume final reveal, reject stale saves, recover interrupted progress exactly once", () => {
  const storage = memory()
  const run = startRun(storage, session, [tracks[0]], reveal)
  assert.ok(readResumableGameSession(storage))
  const final = saveRun(storage, run, transition(reveal, next, run.tracks))!
  assert.equal(saveRun(storage, run, reveal), null)
  const pending = storage.getItem(ACTIVE_RUN_KEY)!
  recordProgress(storage, final)
  storage.setItem(ACTIVE_RUN_KEY, pending)
  recordProgress(storage, loadRun(storage)!)
  assert.equal(readGenreProgress(storage, "usuk").completedRuns, 1)
  assert.equal(loadRun(storage)?.progressRecorded, true)
})

test("skipping unavailable audio ends that song once without inventing attempts or losing earlier points", () => {
  const second = transition(reveal, next, tracks)
  const skip = { type: "SKIP_UNAVAILABLE" } as const
  const state = transition(second, skip, tracks)
  assert.equal(state.phase, "revealing")
  assert.equal(state.score, reveal.score)
  assert.equal(state.trackResults[1].points, 0)
  assert.deepEqual(state.trackResults[1].attempts, ["skip"])
  assert.equal(transition(state, skip, tracks), state)
  assert.equal(transition(state, next, tracks).phase, "completed")
})
