"use client"

import { Check, Music, Search, ChevronRight } from "lucide-react"
import { useId, useState, type RefObject } from "react"
import type { GameMode } from "@/lib/tracks"

export interface GuessSuggestion {
  uri: string
  name: string
  artists: string
  albumImage: string | null
  rawTitle?: string
}

interface GuessPanelProps {
  guess: string
  guesses: string[]
  currentStage: number
  stageDurations: readonly number[]
  suggestions: GuessSuggestion[]
  isSearching: boolean
  showSuggestions: boolean
  audioUnavailable?: boolean
  isDisabled?: boolean
  searchContainerRef: RefObject<HTMLDivElement | null>
  onGuessChange: (value: string) => void
  onFocus: () => void
  onSelectSuggestion: (suggestion: GuessSuggestion) => void
  onSubmitGuess: () => void
  onDismissSuggestions: () => void
  onSkip: () => void
  mode?: GameMode
}

export function GuessPanel({
  guess,
  guesses,
  currentStage,
  stageDurations,
  suggestions,
  isSearching,
  showSuggestions,
  audioUnavailable = false,
  isDisabled = false,
  searchContainerRef,
  onGuessChange,
  onFocus,
  onSelectSuggestion,
  onSubmitGuess,
  onDismissSuggestions,
  onSkip,
  mode = "audio",
}: GuessPanelProps) {
  const isLyricsMode = mode === "lyrics"
  const [active, setActive] = useState(-1)
  const listId = useId()
  const open = showSuggestions && !isSearching && suggestions.length > 0
  const last = currentStage === stageDurations.length - 1
  const previous = guesses.at(-1)
  const nextDuration = stageDurations[currentStage + 1] / 1000
  const select = (index: number) => {
    if (isDisabled || !suggestions[index]) return
    onSelectSuggestion(suggestions[index])
    setActive(-1)
  }
  return (
    <div data-testid="guess-action-panel" className="answer-area">
      {previous && (
        <div role="status" data-testid="attempt-feedback" className="feedback">
          {previous === "SKIPPED" ? (
            "Skipped."
          ) : (
            <>
              <span>“{previous}”</span> wasn’t it.
            </>
          )}{" "}
          {last
            ? "Last try!"
            : isLyricsMode
              ? currentStage >= 3
                ? "Check the title hint."
                : "More lyrics revealed."
              : audioUnavailable
                ? "Try again or skip this song."
                : "You can listen to " + stageDurations[currentStage] / 1000 + "s now."}
          {guesses.length > 1 && (
            <details>
              <summary>Past guesses</summary>
              <ol>
                {guesses.map((g, i) => (
                  <li key={i}>{g === "SKIPPED" ? "Skipped" : g}</li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}
      <div ref={searchContainerRef} className="answer-box">
        <div className="answer-line">
          <Search size={20} />
          <input
            type="text"
            role="combobox"
            aria-label="Song title"
            autoComplete="off"
            enterKeyHint="go"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-activedescendant={
              open && active >= 0 && suggestions[active] ? listId + active : undefined
            }
            placeholder={
              isLyricsMode ? "Know the song? Search title..." : "Know the song? Type a title"
            }
            value={guess}
            onChange={(e) => {
              setActive(-1)
              onGuessChange(e.target.value)
            }}
            onFocus={() => {
              setActive(-1)
              onFocus()
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || isDisabled) return
              if (e.key === "Escape" || e.key === "Tab") {
                setActive(-1)
                onDismissSuggestions()
                return
              }
              if (open && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                e.preventDefault()
                const n = suggestions.length
                const next =
                  e.key === "ArrowDown" ? (active + 1) % n : active <= 0 ? n - 1 : active - 1
                setActive(next)
                document.getElementById(listId + next)?.scrollIntoView({ block: "nearest" })
              } else if (e.key === "Enter") {
                e.preventDefault()
                if (e.repeat) return
                if (open && active >= 0 && suggestions[active]) select(active)
                else if (guess.trim()) {
                  onDismissSuggestions()
                  onSubmitGuess()
                }
              }
            }}
            disabled={isDisabled}
          />
        </div>
        {open && (
          <div role="listbox" id={listId} aria-label="Song suggestions" className="matches">
            {suggestions.map((s, i) => (
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                id={listId + i}
                tabIndex={-1}
                key={s.uri}
                data-testid="guess-suggestion"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(i)}
              >
                <Music size={18} />
                <span>
                  <strong>{s.name}</strong>
                  <small>{s.artists}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="actions">
        <button type="button" className="secondary" onClick={onSkip} disabled={isDisabled}>
          {audioUnavailable
            ? "Skip song"
            : last
              ? "Reveal answer"
              : isLyricsMode
                ? "Next clue"
                : "Skip to " + nextDuration + "s"}
          <ChevronRight size={17} />
        </button>
        <button
          className="primary"
          disabled={isDisabled || !guess.trim()}
          onClick={() => {
            onDismissSuggestions()
            onSubmitGuess()
          }}
        >
          <Check size={18} />
          Submit guess
        </button>
      </div>
      <p className="hint text-center">
        {audioUnavailable
          ? "Skipping this song earns 0 points."
          : last
            ? "Revealing the answer ends this song."
            : isLyricsMode
              ? "Each new clue costs one try."
              : "Replay is free. Skip uses one try."}
      </p>
    </div>
  )
}
