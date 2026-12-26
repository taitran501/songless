import { useCallback, useEffect, useRef, useState } from "react"
import { ClipPlayer } from "./clip-player"
import { isClipUrl } from "@/lib/tracks"

export function useClipPlayback(url: string | null, nextUrl: string | null, duration: number) {
  const [player] = useState(() => new ClipPlayer())
  const [phase, setPhase] = useState<"idle" | "loading" | "playing" | "paused" | "error">("idle")
  const [progress, setProgress] = useState(0)
  const generation = useRef(0)
  const started = useRef(0)
  const elapsed = useRef(0)
  const retried = useRef(false)
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)

  const stop = useCallback(() => {
    generation.current++
    clearInterval(timer.current)
    player.stop()
  }, [player])
  const resetPlayback = useCallback(() => {
    stop()
    elapsed.current = 0
    setPhase("idle")
    setProgress(0)
  }, [stop])
  useEffect(() => {
    retried.current = false
    resetPlayback()
    const hide = () => {
      if (document.hidden) resetPlayback()
    }
    document.addEventListener("visibilitychange", hide)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", hide)
    }
  }, [url, duration, resetPlayback, stop])
  useEffect(() => () => player.dispose(), [player])

  async function playSegment(position = 0) {
    if (!isClipUrl(url)) return false
    stop()
    const token = generation.current
    setPhase("loading")
    try {
      if (!(await player.play(url, position, duration)) || token !== generation.current)
        return false
      started.current = performance.now() - position
      setPhase("playing")
      timer.current = setInterval(() => {
        if (token !== generation.current) return
        const ms = performance.now() - started.current
        setProgress(Math.min(100, (ms / duration) * 100))
        if (ms >= duration) {
          stop()
          setPhase("idle")
        }
      }, 30)
      if (isClipUrl(nextUrl)) player.prefetch(nextUrl)
      return true
    } catch {
      if (token === generation.current) setPhase("error")
      return false
    }
  }
  const pause = async () => {
    if (phase !== "playing") return
    elapsed.current = Math.min(duration - 1, performance.now() - started.current)
    stop()
    setPhase("paused")
  }
  const retryAudioSource = async () => {
    if (retried.current || phase !== "error") return false
    retried.current = true
    return playSegment()
  }
  return {
    progress,
    isPlaying: phase === "playing",
    isPaused: phase === "paused",
    isBuffering: false,
    isResolvingAudio: phase === "loading",
    isRetryingAudio: phase === "loading" && retried.current,
    isPlayerReady: phase !== "loading" && phase !== "error",
    playbackError: phase === "error" ? "Clip unavailable. Retry or skip this track." : null,
    loadingStep: phase === "loading" ? "Loading approved clip…" : null,
    canRetryAudio: phase === "error" && !retried.current,
    playSegment,
    pause,
    resume: async () => {
      await playSegment(elapsed.current)
    },
    pauseCurrentPlayback: async () => stop(),
    resetPlayback,
    disposeCurrentPlayback: async () => resetPlayback(),
    retryAudioSource,
  }
}
