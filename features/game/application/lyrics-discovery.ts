import { z } from "zod"
import { asDiscoveryTrack, songSchema } from "@/features/catalog/discovery"
import { fetchWithTimeout } from "@/lib/request-timeout"
import { browserStorage as storage } from "@/infrastructure/storage/browser"

export const LYRICS_DISCOVERY = "lyrics-discovery-v1"
const key = "songless_lyrics_discovery_recent_v1"
const recentSchema = z.array(z.string().regex(/^Q\d{1,16}$/)).max(512)
const songsSchema = z.array(songSchema.extend({ snippet: z.string().min(1).max(180) })).length(5)

export async function fetchLyricsMix(seed: string) {
  let recent: string[] = []
  try {
    recent = recentSchema.parse(JSON.parse(storage.getItem(key) ?? "[]"))
  } catch {
    storage.removeItem(key)
  }
  const response = await fetchWithTimeout(
    "/api/discovery/lyrics",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seed, recent }),
    },
    12000
  )
  if (!response.ok) throw new Error("Lyrics mix unavailable")
  const songs = songsSchema.parse(await response.json())
  const ids = new Set(songs.map((s) => s.song))
  if (ids.size !== 5) throw new Error("Duplicate lyrics")
  storage.setItem(key, JSON.stringify([...recent.filter((id) => !ids.has(id)), ...ids].slice(-512)))
  return songs.map((song) => ({ ...asDiscoveryTrack(song), lyricsSnippets: [song.snippet] }))
}
