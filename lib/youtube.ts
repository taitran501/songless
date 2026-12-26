import { normalizeMatchText, NON_CANONICAL_VARIANT_TERMS } from "@/lib/song-title"
import type { GameTrack, TrackAudioSourceType } from "@/lib/tracks"

const YOUTUBE_TIMEOUT_MS = 10000
const YOUTUBE_PLAYLIST_ID_PATTERN = /^(PL|UU|FL|LL|RD|OLMC)[a-zA-Z0-9_-]{16,38}$/
const YOUTUBE_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
}
export class YouTubeError extends Error {
  constructor(
    message: string,
    public status = 500
  ) {
    super(message)
  }
}

export interface ParsedYouTubePlaylist {
  playlistName: string
  tracks: GameTrack[]
  scanned?: number
  truncated?: boolean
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
    .replace(/\s*\|\s*(official\s*)?(music\s*)?(video|audio|lyrics?|visualizer|mv).*$/i, "")
    .replace(/\s*-\s*(official\s*)?(music\s*)?(video|audio|lyrics?|lyric video|visualizer|mv).*$/i, "")
    .replace(/\s*\((official\s*)?(music\s*)?(video|audio|lyrics?|lyric video|visualizer|mv).*?\)/gi, "")
    .replace(/\s*\[(official\s*)?(music\s*)?(video|audio|lyrics?|lyric video|visualizer|mv).*?\]/gi, "")
    .replace(/\s+shot by\s+@?\S+.*$/i, "")
    .replace(/^["'“”]+|["'“”]+$/g, "")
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

function parseDuration(durationStr: string): number {
  if (!durationStr) return 0
  const parts = durationStr.split(":").map(Number)
  if (parts.some((part) => Number.isNaN(part))) return 0

  if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000
  if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000
  if (parts.length === 1) return parts[0] * 1000
  return 0
}

async function fetchTextWithTimeout(url: string): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), YOUTUBE_TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      headers: YOUTUBE_HEADERS,
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new YouTubeError("Could not reach YouTube. Try again later.", response.status)
    }

    return await response.text()
  } catch (error) {
    if (error instanceof YouTubeError) throw error
    throw new YouTubeError("YouTube request timed out or failed.", 502)
  } finally {
    clearTimeout(timeout)
  }
}

function readInitialData(html: string): any {
  const match = html.match(/(?:var ytInitialData|ytInitialData)\s*=\s*({[\s\S]*?});<\/script>/)
  if (!match?.[1]) {
    throw new YouTubeError("Could not parse this YouTube playlist.", 422)
  }

  try {
    return JSON.parse(match[1])
  } catch {
    throw new YouTubeError("Could not parse this YouTube playlist.", 422)
  }
}

function readText(runs: any): string {
  if (!Array.isArray(runs)) return ""
  return runs
    .map((run) => run?.text)
    .filter((text): text is string => typeof text === "string")
    .join("")
    .trim()
}

function findAlertText(data: any): string | null {
  const alerts = data?.alerts
  if (!Array.isArray(alerts)) return null
  for (const alert of alerts) {
    const text = alert.alertRenderer?.text?.runs?.[0]?.text
    if (typeof text === "string" && text.trim()) return text
  }
  return null
}

function toYoutubeTrack(input: {
  videoId: string
  title: string
  artist: string
  durationMs: number
  albumImage: string | null
}): GameTrack | null {
  if (!input.videoId || !input.title) return null
  return {
    source: "youtube",
    uri: `youtube:${input.videoId}`,
    videoId: input.videoId,
    name: input.title,
    artists: input.artist || "Unknown Artist",
    duration_ms: input.durationMs || 0,
    albumImage: input.albumImage,
    preview_url: null,
  }
}

function parseLockupItem(item: any): GameTrack | null {
  const lockup = item?.lockupViewModel
  if (!lockup || lockup.contentType !== "LOCKUP_CONTENT_TYPE_VIDEO") return null

  const videoId = lockup.contentId
  const title = lockup.metadata?.lockupMetadataViewModel?.title?.content || "Unknown Title"
  const metadataRows =
    lockup.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows
  const artist = metadataRows?.[0]?.metadataParts?.[0]?.text?.content || "Unknown Artist"
  const overlays = lockup.contentImage?.thumbnailViewModel?.overlays || []
  let durationText = ""
  for (const overlay of overlays) {
    const badgeText =
      overlay.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text
    if (badgeText) {
      durationText = badgeText
      break
    }
  }
  const sources = lockup.contentImage?.thumbnailViewModel?.image?.sources

  return toYoutubeTrack({
    videoId,
    title,
    artist,
    durationMs: parseDuration(durationText),
    albumImage:
      Array.isArray(sources) && sources.length > 0 ? sources[sources.length - 1].url : null,
  })
}

function parsePlaylistVideoItem(item: any): GameTrack | null {
  const videoRenderer = item?.playlistVideoRenderer
  if (!videoRenderer) return null

  const thumbnails = videoRenderer.thumbnail?.thumbnails
  return toYoutubeTrack({
    videoId: videoRenderer.videoId,
    title: videoRenderer.title?.runs?.[0]?.text || "Unknown Title",
    artist: videoRenderer.shortBylineText?.runs?.[0]?.text || "Unknown Artist",
    durationMs: parseInt(videoRenderer.lengthSeconds || "0", 10) * 1000,
    albumImage:
      Array.isArray(thumbnails) && thumbnails.length > 0
        ? thumbnails[thumbnails.length - 1].url
        : null,
  })
}

function collectPlaylistItems(data: any): any[] {
  const tabContent = data.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content
  const sectionList = tabContent?.sectionListRenderer?.contents
  const itemSection = sectionList?.[0]?.itemSectionRenderer?.contents
  const directList = tabContent?.playlistVideoListRenderer?.contents
  const nestedList = itemSection?.[0]?.playlistVideoListRenderer?.contents

  return [itemSection, directList, nestedList]
    .filter((items) => Array.isArray(items))
    .flat()
}

function collectVideoRenderers(node: any, results: any[] = []): any[] {
  if (!node || results.length >= 20) return results

  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoRenderers(item, results)
      if (results.length >= 20) break
    }
    return results
  }

  if (typeof node !== "object") return results

  if (node.videoRenderer?.videoId) {
    results.push(node.videoRenderer)
    return results
  }

  for (const value of Object.values(node)) {
    collectVideoRenderers(value, results)
    if (results.length >= 20) break
  }

  return results
}

export function parseYouTubeSearchHtml(html: string, limit = 6): YouTubeSearchSuggestion[] {
  const data = readInitialData(html)
  const seen = new Set<string>()

  return collectVideoRenderers(data)
    .map((renderer): YouTubeSearchSuggestion | null => {
      const videoId = renderer.videoId
      const rawTitle = readText(renderer.title?.runs) || renderer.title?.simpleText || ""
      const rawArtist =
        readText(renderer.ownerText?.runs) ||
        readText(renderer.shortBylineText?.runs) ||
        "YouTube"
      const thumbnails = renderer.thumbnail?.thumbnails

      if (!videoId || !rawTitle || seen.has(videoId)) return null
      seen.add(videoId)

      const parsed = splitArtistAndTitle(cleanSuggestionTitle(rawTitle), rawArtist)

      return {
        videoId,
        uri: `youtube:${videoId}`,
        name: parsed.name,
        artists: parsed.artist,
        albumImage:
          Array.isArray(thumbnails) && thumbnails.length > 0
            ? thumbnails[thumbnails.length - 1].url
            : null,
        rawTitle,
      }
    })
    .filter((suggestion): suggestion is YouTubeSearchSuggestion => suggestion !== null)
    .slice(0, limit)
}

export function parseYouTubePlaylistHtml(html: string): ParsedYouTubePlaylist {
  const data = readInitialData(html)
  const alertText = findAlertText(data)

  if (alertText) {
    const lower = alertText.toLowerCase()
    if (
      lower.includes("not exist") ||
      lower.includes("private") ||
      lower.includes("unavailable") ||
      alertText.includes("không tồn tại")
    ) {
      throw new YouTubeError(`YouTube playlist error: ${alertText}`, 404)
    }
  }

  const tracks = collectPlaylistItems(data)
    .map((item) => parseLockupItem(item) || parsePlaylistVideoItem(item))
    .filter((track): track is GameTrack => track !== null)

  if (tracks.length === 0) {
    throw new YouTubeError("No playable videos were found in this playlist.", 422)
  }

  return {
    playlistName: data.metadata?.playlistMetadataRenderer?.title || "YouTube Playlist",
    tracks,
    scanned: tracks.length,
    truncated: false,
  }
}

export async function parseYouTubePlaylist(input: string): Promise<ParsedYouTubePlaylist> {
  const playlistId = extractYouTubePlaylistId(input)
  if (!playlistId) {
    throw new YouTubeError("Invalid YouTube playlist URL or ID.", 400)
  }

  const html = await fetchTextWithTimeout(`https://www.youtube.com/playlist?list=${playlistId}`)
  return parseYouTubePlaylistHtml(html)
}

export async function searchYouTubeSuggestions(
  query: string,
  limit = 8
): Promise<YouTubeSearchSuggestion[]> {
  const trimmed = query.trim()
  if (!trimmed) {
    throw new YouTubeError("Search query is required.", 400)
  }

  const html = await fetchTextWithTimeout(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`
  )
  return parseYouTubeSearchHtml(html, limit)
}

export async function searchItunesSuggestions(
  query: string,
  limit = 8
): Promise<YouTubeSearchSuggestion[]> {
  const trimmed = query.trim()
  if (!trimmed) return []

  try {
    const params = new URLSearchParams({
      term: trimmed,
      entity: "song",
      limit: String(Math.min(limit * 2, 20)),
    })
    const response = await fetch(`https://itunes.apple.com/search?${params}`, {
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return []
    const payload = await response.json()
    const results = Array.isArray(payload?.results) ? payload.results : []
    return results
      .filter(
        (item: any) =>
          item &&
          (typeof item.trackId === "number" || typeof item.trackId === "string") &&
          typeof item.trackName === "string" &&
          item.trackName.trim().length > 0 &&
          typeof item.artistName === "string" &&
          item.artistName.trim().length > 0
      )
      .slice(0, limit)
      .map((item: any) => ({
        videoId: "",
        uri: `itunes:${item.trackId}`,
        name: item.trackName.trim(),
        artists: item.artistName.trim(),
        albumImage: typeof item.artworkUrl100 === "string" ? item.artworkUrl100 : null,
      }))
  } catch {
    return []
  }
}
