import { z } from "zod"
import { shuffleTracks } from "@/lib/calibrated-selection"
import type { GameTrack, TrackGenre } from "@/lib/tracks"
import { titleKey } from "@/lib/song-title"

export const genres = ["vpop", "rap", "usuk"] as const
const qid = z.string().regex(/^Q\d+$/)
export const songSchema = z.object({
  song: qid,
  video: z.string().regex(/^[\w-]{11}$/),
  title: z.string().min(1).max(200),
  credits: z.array(z.object({ id: qid, name: z.string().min(1).max(150) })).min(1),
  genre: z.enum(genres),
})
export type Song = z.infer<typeof songSchema>
export const discoverySchema = z.array(songSchema)

export function distinctSongs(songs: Song[]) {
  const seen = new Set<string>()
  return songs.filter((song) => {
    const title = titleKey(song.title, song.genre)
    const keys = [song.song, song.video, ...song.credits.map((c) => c.id + "|" + title)]
    if (keys.some((key) => seen.has(key))) return false
    keys.forEach((k) => seen.add(k))
    return true
  })
}

export function selectMix(
  songs: Song[],
  genre: TrackGenre,
  seed: string,
  recent: string[],
  count = 5
): GameTrack[] {
  const pool = shuffleTracks(distinctSongs(songs.filter((s) => s.genre === genre)), seed)
  const chosen: Song[] = []
  const artists = new Set<string>()
  // Prefer new songs, then the least recently played. Relax artist diversity only if necessary.
  const history = new Map(recent.map((id, i) => [id, i]))
  const rank = (s: Song) => history.get(s.song) ?? -1
  pool.sort((a, b) => rank(a) - rank(b))
  for (const fresh of [true, false]) {
    for (const unique of [true, false]) {
      for (const song of pool) {
        if (chosen.length === count) break
        if (rank(song) < 0 !== fresh || chosen.includes(song)) continue
        if (unique && song.credits.some((c) => artists.has(c.id))) continue
        chosen.push(song)
        song.credits.forEach((c) => artists.add(c.id))
      }
    }
  }
  if (chosen.length < count) throw new Error("Insufficient Discovery tracks")
  return chosen.map(asDiscoveryTrack)
}

export function asDiscoveryTrack(s: Song): GameTrack {
  return {
    source: "youtube",
    uri: "youtube:" + s.video,
    videoId: s.video,
    genre: s.genre,
    name: s.title,
    artists: s.credits.map((c) => c.name).join(", "),
    challengeId: "wd-" + s.song,
    dailyEligible: false,
    audioAnalysisStatus: "needs_review",
    duration_ms: 0,
    albumImage: null,
    preview_url: null,
  }
}
