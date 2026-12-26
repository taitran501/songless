"use client"

import { Loader2, Pause, Play, RotateCcw } from "lucide-react"

interface PlaybackPanelProps {
  progress: number
  isPlayerReady: boolean
  isResolvingAudio: boolean
  loadingStep: string | null
  playbackError: string | null
  canRetryAudio: boolean
  isRetryingAudio: boolean
  isPlaying: boolean
  isPaused: boolean
  isBuffering?: boolean
  onPlay: () => void
  onPause: () => void
  onResume: () => void
  onRetry: () => void | Promise<void>
}

export function PlaybackPanel({
  progress,
  isPlayerReady,
  isResolvingAudio,
  loadingStep,
  playbackError,
  canRetryAudio,
  isRetryingAudio,
  isPlaying,
  isPaused,
  isBuffering = false,
  onPlay,
  onPause,
  onResume,
  onRetry,
}: PlaybackPanelProps) {
  const isLoading = (!isPlayerReady && !playbackError) || (isBuffering && !isPlaying)
  const hasFinished = progress >= 100 && !isPlaying
  const playLabel = isPlaying
    ? "Pause playback"
    : isBuffering
      ? "Loading clip"
      : isPaused
        ? "Resume clip"
        : hasFinished
          ? "Replay clip"
          : "Play preview"

  const status = isBuffering && !isPlaying
    ? "Loading clip…"
    : isLoading
      ? loadingStep || "Preparing audio…"
      : isPlaying
        ? "Playing clip"
        : hasFinished
          ? "Clip finished · Replay anytime"
          : isPaused
            ? "Clip paused"
            : "Press play to listen"
  if (playbackError || isRetryingAudio)
    return (
      <div className="warning text-center">
        <p role="alert" data-testid="audio-error">
          {playbackError || "Checking another source…"}
        </p>
        {(canRetryAudio || isRetryingAudio) && (
          <button
            type="button"
            className="secondary mx-auto mt-2"
            data-testid="audio-retry"
            onClick={onRetry}
            disabled={isRetryingAudio}
          >
            <RotateCcw size={16} />
            Retry audio
          </button>
        )}
      </div>
    )
  return (
    <div className="transport">
      <div className="transport-deck">
        {[0, 1].map((side) => (
          <span className="bars" aria-hidden key={side}>
            {Array.from({ length: 25 }, (_, i) => (
              <i
                key={i}
                className={progress >= (side * 25 + i + 1) * 2 ? "heard" : ""}
                style={{
                  height: Math.round(
                    9 + Math.abs(Math.cos(i * 0.52 + side) * Math.sin(i * 0.33 + side)) * 49
                  ),
                }}
              />
            ))}
          </span>
        ))}
        <button
          data-testid="audio-play-button"
          type="button"
          aria-label={playLabel}
          disabled={!isPlayerReady || isBuffering}
          onClick={isPlaying ? onPause : isPaused ? onResume : onPlay}
        >
          {isLoading ? (
            <Loader2 className="animate-spin" />
          ) : isPlaying ? (
            <Pause fill="currentColor" />
          ) : hasFinished ? (
            <RotateCcw />
          ) : (
            <Play fill="currentColor" />
          )}
        </button>
      </div>
      <p data-testid="audio-playback-status" role="status">
        {isResolvingAudio ? "Finding audio…" : status}
      </p>
    </div>
  )
}
