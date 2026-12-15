import { normalizeGuessText, isRelevantGuessSuggestion } from "@/lib/guessing"
import type { GameTrack } from "@/lib/tracks"
type GuessSuggestion = Pick<GameTrack, "uri" | "name" | "artists" | "albumImage">
export function getLocalTrackSuggestions(query: string, tracks: GameTrack[]): GuessSuggestion[] {
  const normalizedQuery = normalizeGuessText(query)
  if (normalizedQuery.length < 2) return []

  const searchPool = tracks

  return searchPool
    .map((track) => {
      const title = normalizeGuessText(track.name)
      const artists = normalizeGuessText(track.artists)
      const combined = `${artists} ${title}`.trim()
      const titleMatch = title.includes(normalizedQuery)
      const artistMatch = artists.includes(normalizedQuery)
      const combinedMatch = combined.includes(normalizedQuery)

      if (!titleMatch && !artistMatch && !combinedMatch) return null

      const suggestion = {
        uri: track.uri,
        name: track.name,
        artists: track.artists,
        albumImage: track.albumImage,
      }
      if (!isRelevantGuessSuggestion(query, suggestion)) return null

      const score =
        title === normalizedQuery
          ? 0
          : title.startsWith(normalizedQuery)
            ? 1
            : titleMatch
              ? 2
              : artistMatch
                ? 3
                : 4

      return {
        score,
        suggestion,
      }
    })
    .filter((item): item is { score: number; suggestion: GuessSuggestion } => item !== null)
    .sort((a, b) => a.score - b.score || a.suggestion.name.localeCompare(b.suggestion.name))
    .slice(0, 6)
    .map((item) => item.suggestion)
}
