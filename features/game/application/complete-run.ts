import { completeDailyRun } from "@/lib/daily-progress"
import { completeGenreRun } from "@/lib/genre-progress"
import { saveRun, type RunSnapshot, type Store } from "@/features/session/run-repository"

// A crash between these writes replays the same run id on hydration.
export function recordProgress(storage: Store, run: RunSnapshot) {
  if (run.state.phase !== "completed" || run.progressRecorded) return run
  const { session, state } = run
  const result = { score: state.score, solved: state.correctCount, runId: session.runId }
  if (session.kind === "daily" && session.dateKey) {
    completeDailyRun(storage, {
      ...result,
      dateKey: session.dateKey,
      results: state.trackResults,
      completedAt: run.completedAt,
    })
  } else if (session.kind === "genre" && session.genre) {
    completeGenreRun(storage, session.genre, { ...result, bestStreak: state.bestRunStreak })
  }
  return saveRun(storage, run, state, true) ?? run
}
