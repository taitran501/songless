import { analyzeLyricsSnippetQuality } from "@/lib/lyrics-clues"
import type { GameTrack } from "@/lib/tracks"

/**
 * Extracts high-quality, playable lyric snippets from raw plain text lyrics.
 * Automatically identifies verse/chorus stanzas and validates word counts & quality.
 */
export function extractDynamicSnippets(
  plainLyrics: string,
  track: Pick<GameTrack, "name" | "artists">
): string[] {
  if (!plainLyrics || typeof plainLyrics !== "string" || plainLyrics.trim().length === 0) {
    return []
  }

  // 1. Normalize line endings and strip tags like [Verse], [Chorus]
  const cleaned = plainLyrics
    .replace(/\r\n/g, "\n")
    .replace(/^\[(verse|chorus|bridge|intro|outro|hook|pre-chorus|drop).*?\]\s*$/gim, "")
    .replace(/^\((verse|chorus|bridge|intro|outro|hook|pre-chorus|drop).*?\)\s*$/gim, "")
    .trim()

  // Use a complete line or two adjacent lines. Never join unrelated verses.
  const candidateSnippets: { snippet: string; score: number }[] = []
  for (const stanza of cleaned.split(/\n{2,}/)) {
    const lines = stanza.split("\n").map((line) => line.trim())
    for (let i = 0; i < lines.length; i++) {
      for (const span of [1, 2]) {
        if (i + span > lines.length) continue
        const snippet = lines
          .slice(i, i + span)
          .map((line) => line.replace(/\s+/g, " "))
          .join("\n")
        if (!snippet || snippet.length > 180 || /[\[\]♪♫]|https?:|www\.|^.{1,28}:/i.test(snippet))
          continue
        const words = snippet.split(/\s+/)
        if (words.length < 10 || words.length > 22) continue
        const unique = new Set(words.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")))
          .size
        if (unique < words.length * 0.65) continue
        const quality = analyzeLyricsSnippetQuality(track, snippet)
        if (!quality.eligible) continue
        const score =
          quality.visibleCharacterRatio +
          unique / words.length -
          Math.abs(words.length - 14) / 28 +
          (i === 0 ? 0.2 : 0)
        candidateSnippets.push({ snippet, score })
      }
    }
  }

  // 4. Sort by quality score and pick top 3 distinct snippets
  candidateSnippets.sort((a, b) => b.score - a.score)

  const distinctSnippets: string[] = []
  const seenPrefixes = new Set<string>()

  for (const item of candidateSnippets) {
    const prefix = item.snippet.slice(0, 20).toLowerCase()
    if (seenPrefixes.has(prefix)) continue
    seenPrefixes.add(prefix)
    distinctSnippets.push(item.snippet)
    if (distinctSnippets.length >= 3) break
  }

  return distinctSnippets
}
