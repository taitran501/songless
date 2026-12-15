import type { GameTrack } from "@/lib/tracks"

const REVEAL_RATIOS = [0.42, 0.66, 0.84, 1, 1, 1] as const
const MIN_VISIBLE_WORDS = 8
const MIN_VISIBLE_CHARACTER_RATIO = 0.6

export interface LyricsSnippetQuality {
  visibleWordCount: number
  totalWordCount: number
  visibleCharacterRatio: number
  eligible: boolean
}

function removeVietnameseTones(str: string) {
  if (typeof str !== "string") return ""
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
}

function clueTokens(value: string, minimumLength: number) {
  return removeVietnameseTones(value)
    .split(/[^A-Za-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= minimumLength)
}

function isTargetWord(word: string, tokens: Set<string>) {
  const cleanWord = removeVietnameseTones(word)
    .replace(/[^A-Za-z0-9]/g, "")
    .toLowerCase()
  return (
    tokens.has(cleanWord) ||
    clueTokens(word.replace(/[’']/g, ""), 2).some((token) => tokens.has(token.toLowerCase()))
  )
}

function titleTokens(track?: { name?: string }) {
  const name = track?.name || ""
  const tokens = clueTokens(name.replace(/[’']/g, ""), 2)
  if (name.trim().length === 1) tokens.push(removeVietnameseTones(name))
  return new Set(tokens.map((token) => token.toLowerCase()))
}

function titleAndArtistTokens(track?: { name?: string; artists?: string; artist?: string }) {
  const artistTokens = clueTokens(track?.artists || track?.artist || "", 1)
  return new Set([...titleTokens(track), ...artistTokens.map((token) => token.toLowerCase())])
}

function hashString(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function selectLyricsSnippetIndex(track: GameTrack, sessionSeed: string) {
  const snippetCount = track.lyricsSnippets?.length || 0
  if (snippetCount <= 1) return 0
  const eligibleIndices = getEligibleLyricsSnippetIndices(track)
  const candidateIndices =
    eligibleIndices.length > 0
      ? eligibleIndices
      : Array.from({ length: snippetCount }, (_, index) => index)
  const trackKey = track.challengeId || track.uri
  return candidateIndices[hashString(`${sessionSeed}:${trackKey}`) % candidateIndices.length]
}

export function maskTitleAndArtistWords(text: string, track: Pick<GameTrack, "name" | "artists">) {
  const tokens = titleAndArtistTokens(track)

  const words = text.split(/\s+/)
  return words
    .map((word) => {
      if (isTargetWord(word, tokens)) {
        return word.replace(/[A-Za-z0-9\u00C0-\u1EF9]/gi, "_")
      }
      return word
    })
    .join(" ")
}

function usefulCharacterCount(value: string) {
  return Array.from(value.matchAll(/[\p{L}\p{N}]/gu)).length
}

export function analyzeLyricsSnippetQuality(
  track: Pick<GameTrack, "name" | "artists">,
  snippet: string
): LyricsSnippetQuality {
  const words = snippet.split(/\s+/).filter(Boolean)
  const titleWordTokens = titleTokens(track)
  const visibleWords = words.filter(
    (word) => usefulCharacterCount(word) > 0 && !isTargetWord(word, titleWordTokens)
  )
  const totalUsefulCharacters = usefulCharacterCount(snippet)
  const visibleUsefulCharacters = visibleWords.reduce(
    (total, word) => total + usefulCharacterCount(word),
    0
  )
  const visibleCharacterRatio =
    totalUsefulCharacters === 0 ? 0 : visibleUsefulCharacters / totalUsefulCharacters

  return {
    visibleWordCount: visibleWords.length,
    totalWordCount: words.length,
    visibleCharacterRatio,
    eligible:
      visibleWords.length >= MIN_VISIBLE_WORDS &&
      visibleCharacterRatio >= MIN_VISIBLE_CHARACTER_RATIO,
  }
}

export function getEligibleLyricsSnippetIndices(track: GameTrack) {
  return (track.lyricsSnippets || [])
    .map((snippet, index) => ({ index, quality: analyzeLyricsSnippetQuality(track, snippet) }))
    .filter(({ quality }) => quality.eligible)
    .map(({ index }) => index)
}

// Start with a continuous phrase. A nearby line break or pause is worth
// including an extra word or two; a censored title is never part of the phrase.
function phraseOrder(words: string[], available: number[], lineStarts: Set<number>) {
  const target = Math.max(5, Math.min(8, Math.ceil(available.length * REVEAL_RATIOS[0])))
  const limit = Math.max(1, Math.min(available.length - 3, target + 2))
  let best = 0
  let opening = 0
  let bestScore = -Infinity
  for (let i = 0; i < available.length; i++) {
    const start = available[i]
    const seen = new Set<string>()
    let crossedLine = false
    for (let j = i; j < Math.min(i + limit, available.length); j++) {
      const end = available[j]
      if (end !== start + j - i) break
      const length = j - i + 1
      seen.add(words[end].toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))
      if (end > start && lineStarts.has(end)) crossedLine = true
      const begins = lineStarts.has(start) || /[,.!?;:]$/.test(words[start - 1])
      const ends =
        end === words.length - 1 || lineStarts.has(end + 1) || /[,.!?;:]$/.test(words[end])
      const score =
        Math.min(4, length) * 10 -
        Number(crossedLine) * 5 +
        2 * Number(begins) +
        2.5 * Number(ends) +
        seen.size / length -
        Math.abs(target - length) * 0.8
      if (score > bestScore) {
        bestScore = score
        best = i
        opening = length
      }
    }
  }
  // Grow the phrase outward; avoid hopping across censored words.
  let left = best - 1,
    right = best
  const order: number[] = []
  while (left >= 0 || right < available.length) {
    const before = left < 0 ? Infinity : available[left + 1] - available[left]
    const after =
      right >= available.length
        ? Infinity
        : right === best
          ? 0
          : available[right] - available[right - 1]
    order.push(before < after ? available[left--] : available[right++])
  }
  return { order, opening }
}

export function buildLyricsClue(track: GameTrack, stage: number, snippetIndex = 0) {
  const snippets = track.lyricsSnippets ?? []
  const text = snippets[Math.max(0, Math.min(snippetIndex, snippets.length - 1))]
  if (!text) return ""
  const words: string[] = []
  const lineStarts = new Set<number>()
  for (const line of text.normalize("NFC").trim().split(/\n+/)) {
    lineStarts.add(words.length)
    words.push(...line.trim().split(/\s+/))
  }
  const step = Math.min(5, Math.max(0, stage))
  const mask = step === 5 ? titleTokens(track) : titleAndArtistTokens(track)
  const available = words.flatMap((word, i) =>
    !isTargetWord(word, mask) && usefulCharacterCount(word) > 0 ? [i] : []
  )
  const n = available.length
  const { order, opening } = phraseOrder(words, available, lineStarts)
  const count =
    step === 0
      ? opening
      : step >= 3
        ? n
        : Math.max(
            opening,
            Math.min(n - 3 + step, Math.max(opening + step, Math.ceil(n * REVEAL_RATIOS[step])))
          )
  const visible = new Set(order.slice(0, count))
  return words
    .map((word, i) => {
      const token = visible.has(i)
        ? word
        : word.replace(/[\p{L}\p{N}]/gu, isTargetWord(word, mask) ? "_" : "-")
      return (i === 0 ? "" : lineStarts.has(i) ? "\n" : " ") + token
    })
    .join("")
}

// One ellipsis represents an omitted passage, regardless of the number of words.
export function readableLyricsClue(clue: string) {
  return clue
    .split("\n")
    .map((line) => {
      const result: string[] = []
      for (const token of line.split(/\s+/)) {
        if (/[\p{L}\p{N}]/u.test(token)) result.push(token)
        else if (result.length && result.at(-1) !== "…") result.push("…")
      }
      if (result.at(-1) === "…") result.pop()
      return result.join(" ").replace(/[,;:]$/, "")
    })
    .filter(Boolean)
    .join("\n")
}
