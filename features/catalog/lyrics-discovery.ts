import { asDiscoveryTrack, distinctSongs, genres, type Song } from "./discovery"
import { shuffleTracks } from "@/lib/calibrated-selection"
import { fetchLyricsFromLrclib } from "@/lib/lyrics-service"
import { extractDynamicSnippets } from "@/lib/lyrics-extractor"
import { buildLyricsClue, readableLyricsClue } from "@/lib/lyrics-clues"

// Only accept songs from the catalog. Send one short, playable excerpt per song.
export async function buildDiscoveryLyrics(
  catalog: Song[],
  seed: string,
  recent: string[],
  signal: AbortSignal,
  lookup = fetchLyricsFromLrclib
) {
  const history = new Map(recent.map((id, i) => [id, i]))
  const pool = shuffleTracks(distinctSongs(catalog), seed)
  // Alternate genres while drawing from each one's unseen songs first.
  const queues = shuffleTracks(genres, seed + ":genres").map((genre) =>
    pool
      .filter((s) => s.genre === genre)
      .sort((a, b) => (history.get(a.song) ?? -1) - (history.get(b.song) ?? -1))
  )
  const artists = new Set<string>()
  const candidates: Song[] = []
  for (let i = 0; queues.some((q) => q.length) && candidates.length < 10; i++) {
    const song = queues[i % queues.length].shift()
    if (!song || song.credits.some((c) => artists.has(c.id))) continue
    candidates.push(song)
    song.credits.forEach((c) => artists.add(c.id))
  }
  const selected: (Song & { snippet: string })[] = []
  let cursor = 0
  while (selected.length < 5 && cursor < candidates.length) {
    signal.throwIfAborted()
    const batch = candidates.slice(cursor, cursor + Math.min(3, 5 - selected.length))
    cursor += batch.length
    const results = await Promise.all(
      batch.map(async (song) => {
        const lyrics = await lookup(song.title, song.credits[0].name, undefined, signal)
        if (!lyrics) return null
        const track = asDiscoveryTrack(song)
        const snippets = extractDynamicSnippets(lyrics, track)
        const snippet = shuffleTracks(snippets, seed + song.song).find((text) => {
          const first = readableLyricsClue(buildLyricsClue({ ...track, lyricsSnippets: [text] }, 0))
          return first.split(/\s+/).length >= 5 && !first.includes("…") && !first.includes("\n")
        })
        return snippet ? { ...song, snippet } : null
      })
    )
    for (const result of results) if (result) selected.push(result)
  }
  signal.throwIfAborted()
  return selected.length === 5 ? selected : []
}
