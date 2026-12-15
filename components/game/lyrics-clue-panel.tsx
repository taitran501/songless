"use client"

import { Quote } from "lucide-react"
import { maskTitle } from "@/features/game/domain/title-clue"
import { buildLyricsClue, readableLyricsClue } from "@/lib/lyrics-clues"
import type { GameTrack } from "@/lib/tracks"

interface LyricsCluePanelProps {
  track: GameTrack
  currentStage: number
  snippetIndex?: number
}

export function LyricsCluePanel({ track, currentStage, snippetIndex = 0 }: LyricsCluePanelProps) {
  const line = readableLyricsClue(buildLyricsClue(track, currentStage, snippetIndex))
  const titleWords = track.name.trim().split(/\s+/).length
  const genre =
    track.genre === "vpop"
      ? "VPop"
      : track.genre === "usuk"
        ? "US / UK"
        : track.genre === "rap"
          ? "Rap"
          : ""
  return (
    <section data-testid="lyrics-clue-panel" className="clue-sheet">
      <small className="clue-context">
        <Quote size={16} fill="currentColor" />
        {genre ? genre + " · " : ""}Which song is this?
      </small>
      <p data-testid="lyrics-clue" aria-live="polite">
        {line || "Try the title hint below."}
      </p>
      {(currentStage >= 2 || !line) && (
        <small className="title-hint" aria-live="polite">
          {currentStage < 3 && line ? (
            "Title · " + titleWords + (titleWords === 1 ? " word" : " words")
          ) : (
            <>
              Title <b>{maskTitle(track.name, Math.max(0, currentStage - 3), 4)}</b>
            </>
          )}
          {currentStage === 4 && <span>Artist · {track.artists[0]}…</span>}
          {(currentStage >= 5 || !line) && (
            <span data-testid="final-clue-metadata">Artist · {track.artists}</span>
          )}
        </small>
      )}
    </section>
  )
}
