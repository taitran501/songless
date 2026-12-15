import type { GameTrack } from "@/lib/tracks"
import { parseResolvedAudioSource, type ResolvedAudioSource } from "./audio-resolver"

// Fallback metadata is useful within the tab only. Quota errors must not block playback.
export const audioCache = {
  get(key: string, track: GameTrack) {
    try {
      const raw = sessionStorage.getItem(key)
      if (!raw) return null
      const { source, expiresAt } = JSON.parse(raw)
      if (expiresAt > Date.now()) return parseResolvedAudioSource(source, track)
    } catch {
      /* storage unavailable or corrupt */
    }
    this.remove(key)
    return null
  },
  set(key: string, source: ResolvedAudioSource) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ source, expiresAt: Date.now() + 86400000 }))
    } catch {
      /* optional cache */
    }
  },
  remove(key: string) {
    try {
      sessionStorage.removeItem(key)
    } catch {
      /* optional cache */
    }
  },
}
