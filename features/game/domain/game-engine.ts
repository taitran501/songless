import {
  EMPTY_GAME_STATE,
  buildTrackRunResult,
  getTrackResultId,
  type SavedGameState,
} from "@/lib/game-state"
import { isCorrectGuess, type GuessInput } from "@/lib/guessing"
import type { GameTrack } from "@/lib/tracks"

export interface GameRules {
  stageDurations: readonly number[]
  stageScores: readonly number[]
}
export const RULES = {
  stageDurations: [500, 1000, 2000, 4000, 8000, 15000],
  stageScores: [100, 80, 60, 40, 25, 10],
} as const

export type GameState = SavedGameState & { phase: "playing" | "revealing" | "completed" }
export const initialState: GameState = { ...EMPTY_GAME_STATE, phase: "playing" }
export type GameEvent =
  | { type: "SUBMIT_GUESS"; input: Omit<GuessInput, "target"> }
  | { type: "SKIP" }
  | { type: "SKIP_UNAVAILABLE" }
  | { type: "NEXT_TRACK" }

export function transition(
  state: GameState,
  event: GameEvent,
  tracks: readonly GameTrack[],
  rules: GameRules = RULES
): GameState {
  const { currentIndex, currentStage, phase } = state
  const target = tracks[currentIndex]
  if (!target || phase === "completed") return state
  if (event.type === "NEXT_TRACK") {
    if (phase !== "revealing") return state
    if (currentIndex + 1 === tracks.length) return { ...state, phase: "completed" }
    return {
      ...state,
      phase: "playing",
      currentIndex: currentIndex + 1,
      currentStage: 0,
      guesses: [],
    }
  }
  if (phase !== "playing" || (event.type === "SUBMIT_GUESS" && !event.input.guess.trim()))
    return state
  const solved = event.type === "SUBMIT_GUESS" && isCorrectGuess({ ...event.input, target })
  const guesses = [...state.guesses, event.type === "SUBMIT_GUESS" ? event.input.guess : "SKIPPED"]
  if (event.type !== "SKIP_UNAVAILABLE" && !solved && currentStage + 1 < rules.stageScores.length) {
    return { ...state, guesses, currentStage: currentStage + 1 }
  }
  const points = solved ? rules.stageScores[currentStage] : 0
  const result = buildTrackRunResult({
    trackId: getTrackResultId(target),
    guesses,
    solved,
    completedStage: currentStage,
    points,
  })
  const currentStreak = solved ? state.currentStreak + 1 : 0
  return {
    ...state,
    guesses,
    phase: "revealing",
    currentStreak,
    trackResults: [...state.trackResults, result],
    score: state.score + points,
    bestRunStreak: Math.max(state.bestRunStreak, currentStreak),
    correctCount: state.correctCount + Number(solved),
    solvedStageTotal: state.solvedStageTotal + (solved ? currentStage + 1 : 0),
  }
}
