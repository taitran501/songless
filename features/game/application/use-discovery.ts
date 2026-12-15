import { useEffect, useState } from "react"
import { discoverySchema, selectMix, type Song } from "@/features/catalog/discovery"
import { fetchWithTimeout } from "@/lib/request-timeout"
import { browserStorage as storage } from "@/infrastructure/storage/browser"
import type { GameTrack, TrackGenre } from "@/lib/tracks"

export function useDiscovery(enabled = true) {
  const [songs, setSongs] = useState<Song[]>([])
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    setFailed(false)
    fetchWithTimeout("/api/discovery", { signal: controller.signal }, 8000)
      .then(async (response) => {
        if (!response.ok) throw new Error()
        const result = discoverySchema.parse(await response.json())
        if (!controller.signal.aborted) setSongs(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [enabled, attempt])
  return { songs, failed, retry: () => setAttempt((n) => n + 1) }
}

export function nextMix(
  songs: Song[],
  genre: TrackGenre,
  runId: string,
  replacingIn?: GameTrack[]
) {
  const key = "songless_discovery_recent_v1_" + genre
  let recent: string[] = []
  try {
    const value = JSON.parse(storage.getItem(key) ?? "[]")
    if (Array.isArray(value)) recent = value.filter((v) => typeof v === "string")
  } catch {
    /* Ignore invalid history. */
  }
  const pool = replacingIn
    ? songs.filter(
        (song) =>
          !replacingIn.some((t) => t.challengeId === "wd-" + song.song || t.videoId === song.video)
      )
    : songs
  const tracks = selectMix(pool, genre, runId, recent, replacingIn ? 1 : 5)
  const chosen = tracks.map((t) => t.challengeId!.slice(3))
  storage.setItem(
    key,
    JSON.stringify([...recent.filter((id) => !chosen.includes(id)), ...chosen].slice(-Math.max(10, songs.length)))
  )
  return tracks
}
