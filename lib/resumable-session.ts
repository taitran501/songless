import {
  loadRun,
  discardRun,
  type RunSnapshot,
  type Store,
} from "@/features/session/run-repository"
import { recordProgress } from "@/features/game/application/complete-run"

export type ResumableGameSession = RunSnapshot

export function readResumableGameSession(storage: Store) {
  const run = loadRun(storage)
  if (!run) return null
  if (run.state.phase !== "completed") return run
  recordProgress(storage, run)
  return null
}

export function discardResumableGameSession(storage: Store, resumable: ResumableGameSession) {
  discardRun(storage, resumable.session.runId)
}
