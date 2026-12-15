"use client"

import Image from "next/image"

import { Check, Loader2, Music, Search, SkipForward } from "lucide-react"
import { useEffect, useRef, type RefObject } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
  const actionPanelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isLyricsMode) return
    const frame = window.requestAnimationFrame(() => {
      actionPanelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [currentStage, isLyricsMode])

  return (
    <>
      {isLyricsMode ? (
        <div
          data-testid="lyrics-attempt-strip"
          className="bg-[#090d16]/40 backdrop-blur-xl border border-white/5 rounded-2xl p-3 mb-4 ring-1 ring-white/5"
        >
          <div className="grid grid-cols-6 gap-2">
            {Array.from({ length: 6 }).map((_, index) => {
              const isCurrent = index === currentStage
              const isPast = index < currentStage
              const skipped = guesses[index] === "SKIPPED"
              const stateLabel = isCurrent
                ? "current clue"
                : isPast
                  ? skipped
                    ? "skipped"
                    : `guessed ${guesses[index]}`
                  : "locked"

              return (
                <div
                  key={index}
                  aria-label={`Attempt ${index + 1}: ${stateLabel}`}
                  title={`Attempt ${index + 1}: ${stateLabel}`}
                  className={`h-10 rounded-xl border flex items-center justify-center text-xs font-bold transition-colors ${
                    isCurrent
                      ? "border-[#10b981]/60 bg-[#10b981]/15 text-[#34d399] shadow-[0_0_18px_rgba(16,185,129,0.12)]"
                      : isPast
                        ? skipped
                          ? "border-white/10 bg-white/[0.03] text-[#6b7280]"
                          : "border-[#ef4444]/30 bg-[#ef4444]/10 text-[#f87171]"
                        : "border-white/5 bg-[#030712]/30 text-[#374151]"
                  }`}
                >
                  {index + 1}
                </div>
              )
            })}
          </div>
          <p className="mt-2 text-center text-[11px] text-[#6b7280]">
            {currentStage >= 5 ? "Final clue unlocked" : `Clue ${currentStage + 1} of 6`}
          </p>
        </div>
      ) : (
        <div className="bg-[#090d16]/40 backdrop-blur-xl border border-white/5 rounded-2xl p-4 mb-6 space-y-2.5 ring-1 ring-white/5">
          {Array.from({ length: 6 }).map((_, index) => {
            const isCurrent = index === currentStage
            const isPast = index < currentStage
            const skipped = guesses[index] === "SKIPPED"
            return (
              <div
                key={index}
                className={`h-11 flex items-center px-4 rounded-xl border ${
                  isCurrent
                    ? "border-[#10b981]/50 bg-[#10b981]/5 text-gray-200"
                    : isPast
                      ? skipped
                        ? "border-white/5 bg-[#030712]/30 text-[#6b7280] line-through"
                        : "border-[#ef4444]/30 bg-[#ef4444]/10 text-[#ef4444]"
                      : "border-white/5 text-[#374151]"
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-lg flex items-center justify-center text-[10px] mr-3 ${
                    isCurrent
                      ? "bg-[#10b981]/20 text-[#10b981]"
                      : isPast
                        ? skipped
                          ? "bg-[#030712] text-[#6b7280]"
                          : "bg-[#ef4444]/20 text-[#ef4444]"
                        : "bg-white/5"
                  }`}
                >
                  {index + 1}
                </div>
                {isPast ? (
                  <span>{guesses[index]}</span>
                ) : isCurrent ? (
                  <span className="animate-pulse text-[#6b7280]">Listening window unlocked...</span>
                ) : (
                  <span>Locked</span>
                )}
              </div>
            )
          })}
        </div>
      )}

      <div
        ref={actionPanelRef}
        data-testid="guess-action-panel"
        className={`space-y-4 ${isLyricsMode ? "sticky bottom-3 z-20 rounded-2xl border border-white/10 bg-[#060a13]/95 p-3 shadow-2xl backdrop-blur-xl" : ""}`}
      >
        {guesses.length > 0 && currentStage > 0 && currentStage < 6 && (
          <p
            data-testid="attempt-feedback"
            role="status"
            aria-live="polite"
            className="rounded-xl border border-amber-300/15 bg-amber-300/[0.05] px-3 py-2 text-center text-xs text-amber-100"
          >
            {guesses[guesses.length - 1] === "SKIPPED"
              ? `Attempt ${guesses.length} used: skipped. The next ${isLyricsMode ? "clue" : "clip"} is now unlocked.`
              : `Attempt ${guesses.length} used: not this one. The next ${isLyricsMode ? "clue" : "clip"} is now unlocked.`}
          </p>
        )}
        <div ref={searchContainerRef} className="relative">
          <Input
            type="text"
            placeholder={isLyricsMode ? "Know the song? Search title..." : "Know the song? Search artist or title..."}
            value={guess}
            onChange={(event) => onGuessChange(event.target.value)}
            onFocus={() => {
              if (!isDisabled) onFocus()
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault()
                onDismissSuggestions()
                return
              }
              if (event.key === "Enter") {
                event.preventDefault()
                if (!isDisabled) {
                  onDismissSuggestions()
                  onSubmitGuess()
                }
              }
            }}
            disabled={isDisabled}
            className="bg-[#030712]/80 border-white/10 text-white pl-12 h-12 rounded-xl focus-visible:ring-[#10b981]/50 focus-visible:border-[#10b981]/50"
          />
          <Search className="absolute left-4 top-3.5 w-5 h-5 text-[#6b7280]" />
          {isSearching && <Loader2 className="absolute right-4 top-3.5 w-5 h-5 text-[#10b981] animate-spin" />}

          {showSuggestions && suggestions.length > 0 && (
            <div className="mt-2 bg-[#090d16] border border-white/10 rounded-2xl max-h-60 overflow-y-auto divide-y divide-white/5 shadow-2xl">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion.uri}
                  type="button"
                  data-testid="guess-suggestion"
                  onClick={() => {
                    if (!isDisabled) onSelectSuggestion(suggestion)
                  }}
                  disabled={isDisabled}
                  className="w-full cursor-pointer text-left px-4 py-3 hover:bg-white/5 flex items-center space-x-3"
                >
                  {suggestion.albumImage ? (
                    <Image width={40} height={40} unoptimized src={suggestion.albumImage} className="w-10 h-10 rounded-lg object-cover" alt="" />
                  ) : (
                    <div className="w-10 h-10 bg-[#030712] rounded-lg flex items-center justify-center">
                      <Music className="w-4 h-4 text-[#6b7280]" />
                    </div>
                  )}
                  <div className="truncate">
                    <p className="text-gray-200 text-sm font-bold truncate">{suggestion.name}</p>
                    <p className="text-[#6b7280] text-xs truncate">{suggestion.artists}</p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {showSuggestions && !isSearching && guess.trim().length > 2 && suggestions.length === 0 && (
            <div className="mt-2 bg-[#090d16] border border-white/10 rounded-2xl px-4 py-3 shadow-2xl">
              <p className="text-sm text-[#6b7280]">No matching songs found.</p>
            </div>
          )}
        </div>
        <div className="flex gap-3">
          <Button
            onClick={onSkip}
            disabled={isDisabled}
            variant="outline"
            className="flex-1 bg-[#030712]/60 border-white/10 hover:bg-white/5 h-12 rounded-xl text-[#dce5d9]"
          >
            <SkipForward className="w-4 h-4 mr-2" />
            {isLyricsMode
              ? currentStage === 5
                ? "GIVE UP & REVEAL ANSWER (uses 1 attempt)"
                : "REVEAL NEXT CLUE (uses 1 attempt)"
              : currentStage === 5
                ? "REVEAL ANSWER (uses 1 attempt)"
                : `SKIP (+${((stageDurations[currentStage + 1] - stageDurations[currentStage]) / 1000).toFixed(1)}s, uses 1 attempt)`}
          </Button>
          <Button
            onClick={() => {
              onDismissSuggestions()
              onSubmitGuess()
            }}
            className="flex-1 bg-[#10b981] hover:bg-[#10b981]/90 text-black font-bold h-12 rounded-xl"
            disabled={isDisabled || !guess.trim()}
          >
            <Check className="w-4 h-4 mr-2" />
            SUBMIT GUESS
          </Button>
        </div>
      </div>
    </>
  )
}
