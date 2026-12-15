import { normalizeMatchText, NON_CANONICAL_VARIANT_TERMS } from "@/lib/song-title"
import type { TrackAudioSourceType } from "@/lib/tracks"

const YOUTUBE_PLAYLIST_ID_PATTERN = /^(PL|UU|FL|LL|RD|OLMC)[a-zA-Z0-9_-]{16,38}$/
export class YouTubeError extends Error {
  constructor(
    message: string,
    public status = 500
  ) {
    super(message)
  }
}

export interface YouTubeSearchSuggestion {
  videoId: string
  uri: string
  name: string
  artists: string
  albumImage: string | null
  rawTitle?: string
}

export interface YouTubeAudioSourceMatch {
  videoId: string
  matchedTitle: string
  matchedArtists: string
  matchScore: number
  sourceType: TrackAudioSourceType
  rawTitle: string
}

export type YouTubeAudioSourceKind = "direct" | "cached" | "resolved"

export function getYouTubeAudioCacheKey(trackUri: string) {
  return `songless_yt_cache_${encodeURIComponent(trackUri.toLowerCase())}`
}

export function shouldRetryCachedYouTubeSource(
  sourceKind: YouTubeAudioSourceKind,
  retryCount: number
) {
  return sourceKind === "cached" && retryCount === 0
}

export function extractYouTubePlaylistId(input: string): string | null {
  if (!input) return null
  const trimmed = input.trim()
  if (/^[a-zA-Z0-9_-]{18,40}$/.test(trimmed)) return trimmed

  try {
    const url = new URL(trimmed)
    const hostname = url.hostname.toLowerCase()
    const isYouTubeHost =
      hostname === "youtube.com" ||
      hostname.endsWith(".youtube.com") ||
      hostname === "youtu.be" ||
      hostname.endsWith(".youtu.be")
    if (!isYouTubeHost) return null
    const listId = url.searchParams.get("list")
    if (listId && /^[a-zA-Z0-9_-]{18,40}$/.test(listId)) return listId
  } catch {
    // Inputs without a scheme are handled by the explicit host regex below.
  }

  const match = trimmed.match(
    /(?:^|\/\/)(?:www\.|music\.)?youtube\.com\/[^\s?]+\?[^\s#]*\blist=([a-zA-Z0-9_-]{18,40})/i
  )
  return match?.[1] || null
}

export function isYouTubePlaylistInput(input: string): boolean {
  const trimmed = input.trim()
  if (YOUTUBE_PLAYLIST_ID_PATTERN.test(trimmed)) return true
  // A bare identifier is accepted by the API for backwards compatibility,
  // but the UI requires a recognizable YouTube playlist prefix so arbitrary
  // provider IDs are not sent over the network.
  if (/^[a-zA-Z0-9_-]{18,40}$/.test(trimmed)) return false
  return Boolean(extractYouTubePlaylistId(trimmed))
}

function cleanSuggestionTitle(title: string): string {
  return title
    .replace(/\s*\|\s*(official\s*)?(music\s*)?(video|audio|lyrics?).*$/i, "")
    .replace(/\s*-\s*(official\s*)?(music\s*)?(video|audio|lyrics?|lyric video|mv).*$/i, "")
    .replace(/\s*\((official\s*)?(music\s*)?(video|audio|lyrics?|lyric video|mv).*?\)/gi, "")
    .replace(/\s*\[(official\s*)?(music\s*)?(video|audio|lyrics?|lyric video|mv).*?\]/gi, "")
    .replace(/\s+/g, " ")
    .trim()
}

function splitArtistAndTitle(title: string, fallbackArtist: string) {
  const separators = [" - ", " – ", " — "]
  for (const separator of separators) {
    const index = title.indexOf(separator)
    if (index <= 0) continue

    const artist = title.slice(0, index).trim()
    const name = title.slice(index + separator.length).trim()
    if (artist && name) {
      return { artist, name }
    }
  }

  return { artist: fallbackArtist, name: title }
}

function containsMatchTerm(value: string, term: string) {
  const normalizedValue = normalizeMatchText(value)
  const normalizedTerm = normalizeMatchText(term)
  if (!normalizedValue || !normalizedTerm) return false
  return ` ${normalizedValue} `.includes(` ${normalizedTerm} `)
}

function matchTokens(value: string) {
  return normalizeMatchText(value)
    .split(" ")
    .filter((token) => token.length > 0)
}

function artistParts(value: string) {
  return value
    .replace(/\((?:feat\.?|ft\.?|featuring|with)[^)]+\)/gi, "")
    .split(/,|&|\s+(?:feat\.?|ft\.?|featuring|with|x)\s+/i)
    .map((part) => normalizeMatchText(part))
    .filter(Boolean)
}

function artistMatches(target: string, candidateValues: readonly string[]) {
  const targetParts = artistParts(target)
  if (targetParts.length === 0) return false

  const candidateParts = candidateValues.flatMap(artistParts)
  return targetParts.some((targetPart) =>
    candidateParts.some(
      (candidatePart) =>
        candidatePart === targetPart ||
        (targetPart.length >= 3 && candidatePart.includes(targetPart)) ||
        (candidatePart.length >= 3 && targetPart.includes(candidatePart))
    )
  )
}

function artistFromRawTitle(rawTitle: string, fallbackArtist: string) {
  return splitArtistAndTitle(cleanSuggestionTitle(rawTitle), fallbackArtist).artist
}

export function hasVariantQualifier(rawTitle: string, title: string) {
  return NON_CANONICAL_VARIANT_TERMS.some(
    (term) => containsMatchTerm(rawTitle, term) && !containsMatchTerm(title, term)
  )
}

export function sourcePriority(rawTitle: string) {
  const normalized = normalizeMatchText(rawTitle)
  if (containsMatchTerm(normalized, "official audio")) return 30
  if (containsMatchTerm(normalized, "lyric video") || containsMatchTerm(normalized, "lyrics")) return 20
  if (containsMatchTerm(normalized, "official music video") || containsMatchTerm(normalized, "official video")) return 10
  return 0
}

export function getYouTubeSourceType(rawTitle: string): TrackAudioSourceType {
  const normalized = normalizeMatchText(rawTitle)
  if (containsMatchTerm(normalized, "official audio")) return "official_audio"
  if (containsMatchTerm(normalized, "lyric video") || containsMatchTerm(normalized, "lyrics")) return "lyric_video"
  if (containsMatchTerm(normalized, "official music video") || containsMatchTerm(normalized, "official video")) {
    return "music_video"
  }
  if (
    containsMatchTerm(normalized, "live") ||
    containsMatchTerm(normalized, "performance") ||
    containsMatchTerm(normalized, "concert")
  ) {
    return "performance"
  }
  return "unknown"
}

export function resolveYouTubeAudioSourceFromSuggestions(
  input: { title: string; artists: string; excludeVideoIds?: readonly string[] },
  suggestions: YouTubeSearchSuggestion[]
): YouTubeAudioSourceMatch | null {
  const targetTitle = normalizeMatchText(input.title)
  const targetArtistTokens = new Set(matchTokens(input.artists))
  const excludedVideoIds = new Set(input.excludeVideoIds || [])
  if (!targetTitle || targetArtistTokens.size === 0) return null

  const matches = suggestions
    .map((suggestion) => {
      if (excludedVideoIds.has(suggestion.videoId)) return null
      const candidateTitle = normalizeMatchText(suggestion.name)
      const rawTitle = suggestion.rawTitle || `${suggestion.artists} - ${suggestion.name}`
      const normalizedRawTitle = normalizeMatchText(rawTitle)
      const titleMatches =
        candidateTitle === targetTitle ||
        candidateTitle.startsWith(`${targetTitle} `) ||
        candidateTitle.endsWith(` ${targetTitle}`)
      if (!titleMatches) return null

      if (hasVariantQualifier(normalizedRawTitle, targetTitle)) return null

      const candidateArtists = [
        suggestion.artists,
        artistFromRawTitle(rawTitle, suggestion.artists),
      ]
      if (!artistMatches(input.artists, candidateArtists)) return null

      const candidateArtistTokens = new Set(candidateArtists.flatMap(matchTokens))

      const exactTitleScore = candidateTitle === targetTitle ? 100 : 80
      const artistScore = [...targetArtistTokens].filter((token) =>
        candidateArtistTokens.has(token)
      ).length * 5

      return {
        videoId: suggestion.videoId,
        matchedTitle: suggestion.name,
        matchedArtists: suggestion.artists,
        matchScore: exactTitleScore + artistScore + sourcePriority(rawTitle),
        sourceType: getYouTubeSourceType(rawTitle),
        rawTitle,
      }
    })
    .filter((match): match is YouTubeAudioSourceMatch => match !== null)
    .sort((left, right) => right.matchScore - left.matchScore)

  return matches[0] || null
}

export function parseVideoLabel(rawTitle:string, channel:string) {
  return splitArtistAndTitle(cleanSuggestionTitle(rawTitle),channel)
}
