"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import type { GuessSuggestion } from "@/components/game/guess-panel"
import { useGameState } from "@/hooks/use-game-state"
import { useAudioPlayback } from "@/hooks/use-audio-playback"
import { browserStorage as storage } from "@/infrastructure/storage/browser"
import { useToast } from "@/hooks/use-toast"
import { captureProductEvent, getRunAnalyticsContext } from "@/lib/analytics"
import {
  EMPTY_DAILY_PROGRESS,
  readDailyProgress,
  type DailyProgressState,
} from "@/lib/daily-progress"
import { createRunId, isGenreSession } from "@/lib/game-session"
import {
  EMPTY_GENRE_PROGRESS,
  readGenreProgress,
  rememberGenreRun,
  type GenreProgressRecord,
} from "@/lib/genre-progress"
import {
  dedupeGuessSuggestions,
  getGuessSuggestionSourcePriority,
  isRelevantGuessSuggestion,
} from "@/lib/guessing"
import { getGameNavigation } from "@/lib/game-navigation"
import { fetchWithTimeout } from "@/lib/request-timeout"
import { getOpaqueDifficultyKey } from "@/lib/track-difficulty"
import { rememberLyricsRun, rotateLyricsSnippets } from "@/lib/lyrics-runs"
import { buildRunShareText, copyShareText, resolveShareUrl } from "@/lib/sharing"
import type { GameMode, GameTrack } from "@/lib/tracks"

import { getLocalTrackSuggestions } from "../domain/suggestions"
import { CURATED_TRACKS } from "@/lib/curated-tracks"
import { LYRICS_DISCOVERY, fetchLyricsMix } from "./lyrics-discovery"
import { useDiscovery, nextMix } from "./use-discovery"
import { createGenreReplay, createLyricsReplay, createReplayRunId } from "./replay"
function waitForNextPaint() {
  return new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve())
  })
}

export function useGameController() {
  const router = useRouter()
  const { toast } = useToast()
  const {
    currentIndex,
    currentStage,
    guesses,
    score,
    correctCount,
    solvedStageTotal,
    currentStreak,
    bestRunStreak,
    trackResults,
    stageDurations,
    stageScores,
    session,
    tracks,
    phase,
    isLoading,
    dispatch,
    replaceDiscoveryTrack,
    replay,
    discard,
  } = useGameState()
  const currentTrack = tracks[currentIndex]
  const result = trackResults[currentIndex]
  const showModal = phase === "revealing"
  const modalContent =
    showModal && result
      ? {
          correct: result.status === "solved",
          track: currentTrack,
          guesses,
          trackIndex: currentIndex,
          pointsEarned: result.points,
        }
      : null
  const isRunComplete = phase === "completed"
  const [guess, setGuess] = useState("")
  const [suggestions, setSuggestions] = useState<GuessSuggestion[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [selectedUri, setSelectedUri] = useState<string | null>(null)
  const [selectedSuggestion, setSelectedSuggestion] = useState<GuessSuggestion | null>(null)
  const [genreProgress, setGenreProgress] = useState<GenreProgressRecord>(EMPTY_GENRE_PROGRESS)
  const [dailyProgress, setDailyProgress] = useState<DailyProgressState>(EMPTY_DAILY_PROGRESS)
  const [isTrackTransitioning, setIsTrackTransitioning] = useState(false)
  const searchContainerRef = useRef<HTMLDivElement>(null)
  const youtubeContainerRef = useRef<HTMLDivElement>(null)
  const roundActionLockRef = useRef(false)
  const nextActionLockRef = useRef(false)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suggestionsAbortControllerRef = useRef<AbortController | null>(null)
  const suggestionsRequestIdRef = useRef(0)
  const [isRoundActionPending, setIsRoundActionPending] = useState(false)
  const [isNextPending, setIsNextPending] = useState(false)
  const gameMode: GameMode = session?.playbackMode ?? "audio"
  const dailyDate = session?.dateKey ?? null
  const isLyricsMode = gameMode === "lyrics"
  const isLyricsDiscovery = session?.kind === "lyrics" && session.id === LYRICS_DISCOVERY
  const [loadingMix, setLoadingMix] = useState(false)

  const discovery = useDiscovery(session?.kind === "discovery")
  const captureCalibrationAttempt = useCallback(
    (
      track: GameTrack,
      result: "solved" | "failed" | "skipped" | "revealed",
      attempt: number,
      stage: number
    ) => {
      if (session?.kind === "discovery" || isLyricsDiscovery) return
      captureProductEvent({
        name: "track_calibration_attempt",
        properties: {
          difficultyKey: getOpaqueDifficultyKey(track),
          mode: gameMode,
          attempt,
          stage,
          result,
        },
      })
    },
    [gameMode, session?.kind, isLyricsDiscovery]
  )

  const isRoundLocked =
    isRunComplete || isRoundActionPending || isNextPending || isTrackTransitioning || showModal
  const navigation = getGameNavigation(session)

  const playback = useAudioPlayback({
    nextTrack: tracks[currentIndex + 1],
    currentTrack: isLyricsMode || isRunComplete ? undefined : currentTrack,
    currentStage,
    stageDurations,
    youtubeContainerRef,
  })

  useEffect(() => {
    if (!session && !isLoading) router.push("/playlist")
    if (isGenreSession(session)) setGenreProgress(readGenreProgress(storage, session.genre))
    if (session?.kind === "daily") setDailyProgress(readDailyProgress(storage))
  }, [session, router, isLoading])

  const cancelSearchSuggestions = useCallback(() => {
    suggestionsRequestIdRef.current += 1
    if (searchTimer.current) {
      clearTimeout(searchTimer.current)
      searchTimer.current = null
    }
    suggestionsAbortControllerRef.current?.abort()
    suggestionsAbortControllerRef.current = null
    setIsSearching(false)
  }, [])

  useEffect(() => {
    cancelSearchSuggestions()
    const trimmed = guess.trim()
    if (selectedUri || trimmed.length < 2) {
      setSuggestions([])
      setShowSuggestions(false)
      return
    }
    const localSuggestions = dedupeGuessSuggestions([
      ...getLocalTrackSuggestions(guess, tracks),
      ...getLocalTrackSuggestions(guess, CURATED_TRACKS),
    ]).slice(0, 6)
    setSuggestions(localSuggestions)
    setShowSuggestions(true)
    if (localSuggestions.length >= 6) {
      setIsSearching(false)
      return
    }

    const requestId = ++suggestionsRequestIdRef.current
    const controller = new AbortController()
    suggestionsAbortControllerRef.current = controller
    setIsSearching(true)
    searchTimer.current = setTimeout(() => {
      void (async () => {
        try {
          const response = await fetchWithTimeout(
            `/api/youtube/suggestions?q=${encodeURIComponent(trimmed)}`,
            { signal: controller.signal },
            8_000
          )
          if (requestId !== suggestionsRequestIdRef.current || controller.signal.aborted) return
          if (response.ok) {
            const data = await response.json()
            if (requestId !== suggestionsRequestIdRef.current || controller.signal.aborted) return
            const externalSuggestions = dedupeGuessSuggestions(
              (Array.isArray(data) ? data : [])
                .filter(
                  (suggestion: GuessSuggestion) =>
                    Boolean(suggestion?.uri) && isRelevantGuessSuggestion(guess, suggestion)
                )
                .sort(
                  (left: GuessSuggestion, right: GuessSuggestion) =>
                    getGuessSuggestionSourcePriority(right) -
                    getGuessSuggestionSourcePriority(left)
                )
            )
            setSuggestions(
              dedupeGuessSuggestions([...localSuggestions, ...externalSuggestions]).slice(0, 6)
            )
            setShowSuggestions(true)
          }
        } catch (error) {
          if (controller.signal.aborted || requestId !== suggestionsRequestIdRef.current) return
          console.warn("Search failed:", error)
        } finally {
          if (requestId === suggestionsRequestIdRef.current) {
            setIsSearching(false)
            if (suggestionsAbortControllerRef.current === controller) {
              suggestionsAbortControllerRef.current = null
            }
          }
        }
      })()
    }, 250)
    return cancelSearchSuggestions
  }, [cancelSearchSuggestions, guess, selectedUri, tracks])

  useEffect(() => {
    cancelSearchSuggestions()
    setSuggestions([])
    setShowSuggestions(false)
  }, [cancelSearchSuggestions, currentIndex])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false)
      }
    }

    document.addEventListener("click", handleClickOutside)
    return () => document.removeEventListener("click", handleClickOutside)
  }, [])

  const resetInput = () => {
    setGuess("")
    setSelectedUri(null)
    setSelectedSuggestion(null)
    setShowSuggestions(false)
  }

  const stopRoundPlayback = async () => {
    if (isLyricsMode) return
    playback.resetPlayback()
    await playback.pauseCurrentPlayback()
  }

  const audioUnavailable =
    !isLyricsMode && session?.kind !== "discovery" && Boolean(playback.playbackError)
  const submitAttempt = async (skip: boolean) => {
    if (!session || !currentTrack || isRoundLocked || roundActionLockRef.current) return
    roundActionLockRef.current = true
    setIsRoundActionPending(true)
    try {
      await stopRoundPlayback()
      const next = dispatch(
        skip
          ? { type: audioUnavailable ? "SKIP_UNAVAILABLE" : "SKIP" }
          : {
              type: "SUBMIT_GUESS",
              input: { guess, selectedUri, selectedSuggestion },
            }
      )
      if (!next) return
      const context = {
        ...getRunAnalyticsContext(session),
        trackNumber: currentIndex + 1,
        stage: currentStage + 1,
      }
      const outcome = next.trackResults[currentIndex]
      const solved = outcome?.status === "solved"
      if (!skip)
        captureProductEvent({
          name: "guess_submitted",
          properties: { ...context, correct: solved },
        })
      if (outcome) {
        if (!audioUnavailable)
          captureCalibrationAttempt(
            currentTrack,
            solved ? "solved" : skip ? "skipped" : "failed",
            next.guesses.length,
            currentStage + 1
          )
        captureProductEvent({
          name: "track_completed",
          properties: { ...context, solved, score: outcome.points },
        })
      } else {
        captureProductEvent({
          name: "clue_advanced",
          properties: {
            ...context,
            stage: next.currentStage + 1,
            reason: skip ? "skip" : "wrong",
          },
        })
      }
      resetInput()
    } finally {
      roundActionLockRef.current = false
      setIsRoundActionPending(false)
    }
  }

  const handleNextSong = async () => {
    if (!showModal || nextActionLockRef.current || isRunComplete) return

    nextActionLockRef.current = true
    setIsNextPending(true)

    try {
      setIsTrackTransitioning(true)
      await waitForNextPaint()
      await playback.disposeCurrentPlayback()

      const next = dispatch({ type: "NEXT_TRACK" })
      if (next?.phase === "completed" && session) {
        const startedAt = session.startedAt ? new Date(session.startedAt).getTime() : Number.NaN
        const durationMs = Number.isFinite(startedAt)
          ? Math.max(0, Date.now() - startedAt)
          : undefined
        captureProductEvent({
          name: "run_completed",
          properties: {
            ...getRunAnalyticsContext(session),
            totalTracks: tracks.length,
            solvedCount: correctCount,
            score,
            ...(durationMs === undefined ? {} : { durationMs }),
          },
        })
      }
    } finally {
      nextActionLockRef.current = false
      setIsNextPending(false)
      setIsTrackTransitioning(false)
    }
  }

  // The current run is checkpointed on every attempt. Going home should not
  // destroy a game the player can continue, even from a result dialog.
  const requestExitRun = async () => {
    await stopRoundPlayback()
    router.push(navigation.exitRoute)
  }

  const handleSummaryExit = () => {
    playback.resetPlayback()
    discard()
    router.push(navigation.secondaryRoute)
  }

  const handleReplayPlaylist = async () => {
    if (session && isLyricsDiscovery) {
      if (loadingMix) return
      setLoadingMix(true)
      try {
        const runId = createRunId("lyrics")
        const nextTracks = await fetchLyricsMix(runId)
        replay(
          { ...session, runId, startedAt: new Date().toISOString(), status: "active" },
          nextTracks
        )
      } catch {
        toast({
          title: "Couldn’t load enough clues",
          description: "Try again or play Lyrics quick mix from Home.",
        })
      } finally {
        setLoadingMix(false)
      }
      return
    }
    await stopRoundPlayback()
    if (session) {
      const genreReplay = isGenreSession(session) ? createGenreReplay(session, tracks) : null
      const lyricsReplay = session.kind === "lyrics" ? createLyricsReplay(session, tracks) : null
      const runId =
        genreReplay?.runId ?? lyricsReplay?.runId ?? createReplayRunId(session, tracks[0])
      let nextTracks = genreReplay?.tracks ?? lyricsReplay?.tracks ?? tracks
      if (lyricsReplay) nextTracks = rotateLyricsSnippets(storage, nextTracks, runId)
      if (session.kind === "discovery" && session.genre) {
        try {
          nextTracks = nextMix(discovery.songs, session.genre, runId)
        } catch {
          if (discovery.failed) discovery.retry()
          toast({ title: "Mix unavailable", description: "Try again in a few seconds." })
          return
        }
      }
      replay(
        { ...session, runId, startedAt: new Date().toISOString(), status: "active" },
        nextTracks
      )
      if (genreReplay) {
        if (isGenreSession(session)) {
          rememberGenreRun(storage, session.genre, genreReplay.tracks)
        }
      } else if (lyricsReplay) {
        rememberLyricsRun(storage, lyricsReplay.tracks)
      }
    }
  }

  const handleLoadAnotherPlaylist = () => {
    playback.resetPlayback()
    discard()
    router.push(navigation.secondaryRoute)
  }

  const handleShareRun = async () => {
    if (!session) return

    try {
      const appUrl = resolveShareUrl(process.env.NEXT_PUBLIC_APP_URL, window.location.origin)
      const shareText = buildRunShareText({
        kind: session.kind,
        dateKey: session.dateKey,
        score,
        solved: correctCount,
        totalTracks: tracks.length,
        bestRunStreak,
        results: trackResults,
        appUrl,
      })
      await copyShareText(navigator.clipboard, shareText)
      captureProductEvent({
        name: "result_shared",
        properties: {
          ...getRunAnalyticsContext(session),
          scope: "run",
          success: true,
        },
      })
      toast({
        title: "Run copied!",
        description: "Your complete result is ready to share.",
      })
    } catch (error) {
      if (session) {
        captureProductEvent({
          name: "result_shared",
          properties: {
            ...getRunAnalyticsContext(session),
            scope: "run",
            success: false,
          },
        })
      }
      console.error("Failed to copy run result:", error)
      toast({
        title: "Copy failed",
        description: "Clipboard access failed. Try sharing the run again.",
        variant: "destructive",
      })
    }
  }

  const handlePlay = async () => {
    const started = await playback.playSegment()
    if (!started && !playback.isPlayerReady && !playback.playbackError) {
      toast({
        title: "Audio loading",
        description: "Still fetching audio source. Please wait a second and try again.",
        variant: "destructive",
      })
    }
  }

  const onRetry = async () => {
    if (session?.kind === "discovery" && session.genre) {
      if (isRoundLocked) return
      try {
        const [track] = nextMix(
          discovery.songs,
          session.genre,
          session.runId + currentTrack.uri,
          tracks
        )
        replaceDiscoveryTrack(track)
        resetInput()
      } catch {
        if (discovery.failed) discovery.retry()
        toast({
          title: "No replacement available",
          description: "Try again later or skip this song.",
        })
      }
      return
    }
    if (session) {
      captureProductEvent({
        name: "audio_retry",
        properties: {
          ...getRunAnalyticsContext(session),
          trackNumber: currentIndex + 1,
          outcome: "requested",
        },
      })
    }
    const retried = await playback.retryAudioSource()
    if (session) {
      captureProductEvent({
        name: "audio_retry",
        properties: {
          ...getRunAnalyticsContext(session),
          trackNumber: currentIndex + 1,
          success: retried,
          outcome: retried ? "succeeded" : "exhausted",
        },
      })
    }
  }

  const onReportAudio = () => {
    if (session) {
      captureProductEvent({
        name: "audio_quality_reported",
        properties: {
          ...getRunAnalyticsContext(session),
          trackNumber: currentIndex + 1,
          reason: "other",
        },
      })
    }
    toast({
      title: "Playback issue noted",
      description: "Thanks — this track will be reviewed for the next catalog refresh.",
    })
  }

  return {
    router,
    isLoading,
    tracks,
    isRunComplete,
    correctCount,
    solvedStageTotal,
    stageScores,
    score,
    trackResults,
    dailyDate,
    session,
    isLyricsMode,
    isLyricsDiscovery,
    loadingMix,
    handleSummaryExit,
    navigation,
    bestRunStreak,
    genreProgress,
    dailyProgress,
    handleShareRun,
    handleReplayPlaylist,
    handleLoadAnotherPlaylist,
    currentIndex,
    currentStreak,
    youtubeContainerRef,
    requestExitRun,
    currentTrack,
    currentStage,
    guesses,
    stageDurations,
    playback,
    handlePlay,
    onRetry,
    guess,
    suggestions,
    isSearching,
    showSuggestions,
    isRoundLocked,
    searchContainerRef,
    setGuess,
    setSelectedUri,
    setSelectedSuggestion,
    setShowSuggestions,
    cancelSearchSuggestions,
    submitAttempt,
    audioUnavailable,
    gameMode,
    showModal,
    modalContent,
    isTrackTransitioning,
    handleNextSong,
    isNextPending,
    onReportAudio,
  }
}
