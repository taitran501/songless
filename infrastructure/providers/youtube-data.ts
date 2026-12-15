import { z } from "zod"
import {
  YouTubeError,
  extractYouTubePlaylistId,
  resolveYouTubeAudioSourceFromSuggestions,
  parseVideoLabel,
  type YouTubeAudioSourceMatch,
} from "@/lib/youtube"
import { CURATED_TRACKS } from "@/lib/curated-tracks"
import { published } from "@/features/catalog/published"

const pageSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({ videoId: z.string() }).or(z.string()).optional(),
      snippet: z
        .object({
          title: z.string(),
          channelTitle: z.string().optional(),
          resourceId: z.object({ videoId: z.string().optional() }).optional(),
        })
        .optional(),
    })
  ),
  nextPageToken: z.string().optional(),
})
async function read(endpoint: string, params: Record<string, string>, signal: AbortSignal) {
  const key = process.env.YOUTUBE_DATA_API_KEY
  if (!key)
    throw new YouTubeError("YouTube access is not configured. Try Daily or Genre practice.", 503)
  const url =
    "https://www.googleapis.com/youtube/v3/" + endpoint + "?" + new URLSearchParams(params)
  try {
    const response = await fetch(url, {
      signal,
      headers: { "X-Goog-Api-Key": key },
      cache: "no-store",
    })
    const body = await response.json()
    if (
      response.status === 429 ||
      /quota|rateLimit/i.test(body?.error?.errors?.[0]?.reason ?? "")
    ) {
      throw new YouTubeError("YouTube request limit reached. Please try later.", 429)
    }
    if ([403, 404].includes(response.status))
      throw new YouTubeError("Playlist is private or unavailable.", response.status)
    if (!response.ok) throw new YouTubeError("YouTube is unavailable. Try again later.", 502)
    return pageSchema.parse(body)
  } catch (error) {
    if (error instanceof YouTubeError) throw error
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      throw new YouTubeError("Invalid YouTube response.", 422)
    throw new YouTubeError("YouTube request timed out or failed.", 502)
  }
}

export async function importPlaylist(input: string) {
  const playlistId = extractYouTubePlaylistId(input)
  if (!playlistId) throw new YouTubeError("Invalid YouTube playlist URL or ID.", 400)
  const signal = AbortSignal.timeout(15000)
  const meta = await read(
    "playlists",
    { part: "snippet", id: playlistId, fields: "items(snippet/title)" },
    signal
  )
  const playlistName = meta.items[0]?.snippet?.title
  if (!playlistName) throw new YouTubeError("Playlist is private or unavailable.", 404)
  const mappings = new Map(published.flatMap((t) => t.youtubeIds.map((id) => [id, t.id] as const)))
  const tracks = new Map<string, (typeof CURATED_TRACKS)[number]>()
  let pageToken = ""
  let scanned = 0
  for (let page = 0; page < 4; page++) {
    const data = await read(
      "playlistItems",
      {
        part: "snippet",
        playlistId,
        maxResults: "50",
        fields: "nextPageToken,items(snippet(title,resourceId/videoId))",
        ...(pageToken ? { pageToken } : {}),
      },
      signal
    )
    for (const item of data.items.slice(0, 50)) {
      scanned++
      const id = item.snippet?.resourceId?.videoId
      if (!id || /^(private|deleted) video$/i.test(item.snippet?.title ?? "")) continue
      const track = CURATED_TRACKS.find(
        (t) => t.videoId === id || (t.challengeId && t.challengeId === mappings.get(id))
      )
      if (track?.dailyEligible) tracks.set(track.uri, track)
    }
    pageToken = data.nextPageToken ?? ""
    if (!pageToken) break
  }
  if (!tracks.size)
    throw new YouTubeError(
      "No approved tracks matched the first " + scanned + " entries. Try another public playlist.",
      422
    )
  return { playlistName, tracks: [...tracks.values()], scanned, truncated: !!pageToken }
}

export async function searchVideos(q: string) {
  const page = await read(
    "search",
    {
      q,
      part: "snippet",
      type: "video",
      videoEmbeddable: "true",
      maxResults: "10",
      fields: "items(id/videoId,snippet(title,channelTitle))",
    },
    AbortSignal.timeout(8000)
  )
  return page.items.flatMap(({ id, snippet }) => {
    if (!id || typeof id === "string" || !snippet) return []
    const { name, artist } = parseVideoLabel(snippet.title, snippet.channelTitle || "")
    return [
      {
        uri: "youtube:" + id.videoId,
        videoId: id.videoId,
        rawTitle: snippet.title,
        name,
        artists: artist,
        albumImage: null,
      },
    ]
  })
}

export async function searchYouTubeVideo(
  title: string,
  artists: string,
  options: { excludeVideoIds?: readonly string[] } = {}
): Promise<YouTubeAudioSourceMatch> {
  const trimmedTitle = title.trim()
  const trimmedArtists = artists.trim()
  if (!trimmedTitle || !trimmedArtists) {
    throw new YouTubeError("Track title and artists are required.", 400)
  }

  const suggestions = await searchVideos(trimmedArtists + " - " + trimmedTitle + " official audio")
  const match = resolveYouTubeAudioSourceFromSuggestions(
    {
      title: trimmedTitle,
      artists: trimmedArtists,
      excludeVideoIds: options.excludeVideoIds,
    },
    suggestions
  )
  if (!match) {
    throw new YouTubeError("No verified YouTube audio source was found for this track.", 404)
  }

  return match
}
