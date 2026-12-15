import { Trophy } from "lucide-react"
import type { GameMode } from "@/lib/tracks"

interface ProgressPanelProps {
  currentIndex: number
  totalTracks: number
  currentStage: number
  stageDurations: readonly number[]
  points: number
  score: number
  mode: GameMode
}

export function ProgressPanel({
  currentIndex,
  totalTracks,
  currentStage,
  stageDurations,
  points,
  score,
  mode,
}: ProgressPanelProps) {
  const count = stageDurations.length
  return (
    <section className="round-progress">
      <div className="round-head">
        <h2>
          Track {currentIndex + 1} of {totalTracks}
        </h2>
        <span className="score">
          <Trophy size={17} /> {score} pts
        </span>
      </div>
      <div className="stage-info">
        <span>
          Try{" "}
          <b>
            {currentStage + 1} / {count}
          </b>
        </span>
        <span>
          Worth <b>{points} pts</b>
        </span>
      </div>
      <div className="steps" aria-label={mode === "lyrics" ? "Clue progress" : "Clip lengths"}>
        {stageDurations.map((time, i) => (
          <span
            key={i}
            aria-current={i === currentStage ? "step" : undefined}
            className={i === currentStage ? "now" : i < currentStage ? "used" : ""}
          >
            {mode === "audio" ? time / 1000 + "s" : null}
          </span>
        ))}
      </div>
    </section>
  )
}
