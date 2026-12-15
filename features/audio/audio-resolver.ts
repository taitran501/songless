import {
  isYoutubeTrack,
  type AudioAnalysisStatus,
  type GameTrack,
  type TrackAudioSourceType,
} from "@/lib/tracks"

const YOUTUBE_VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{6,32}$/
const AUDIO_SOURCE_TYPES: readonly TrackAudioSourceType[] = [
  "official_audio",
  "lyric_video",
  "music_video",
  "performance",
  "unknown",
]

export interface ResolvedAudioSource {
  videoId: string
  sourceType: TrackAudioSourceType
  rawTitle: string
  matchedTitle: string
  matchedArtists: string
  audioStartSeconds?: number
  audioFirstManifest?: boolean
  audioAnalysisStatus?: AudioAnalysisStatus
  audioStartVerified: boolean
}

function validAudioStart(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined
}

function isApprovedAudioStart(
  audioStartSeconds: number | undefined,
  audioAnalysisStatus: AudioAnalysisStatus | undefined,
  audioFirstManifest: boolean | undefined
) {
  return (
    audioAnalysisStatus === "approved" &&
    audioStartSeconds !== undefined &&
    (audioStartSeconds !== 0 || audioFirstManifest === true)
  )
}

export function createResolvedAudioSource(track: GameTrack, videoId: string): ResolvedAudioSource {
  const audioStartSeconds = validAudioStart(track.audioStartSeconds)
  return {
    videoId,
    sourceType: track.sourceType ?? "unknown",
    rawTitle: `${track.artists} - ${track.name}`,
    matchedTitle: track.name,
    matchedArtists: track.artists,
    ...(audioStartSeconds === undefined ? {} : { audioStartSeconds }),
    ...(track.audioFirstManifest === undefined
      ? {}
      : { audioFirstManifest: track.audioFirstManifest }),
    ...(track.audioAnalysisStatus === undefined
      ? {}
      : { audioAnalysisStatus: track.audioAnalysisStatus }),
    audioStartVerified: isApprovedAudioStart(
      audioStartSeconds,
      track.audioAnalysisStatus,
      track.audioFirstManifest
    ),
  }
}

export function parseResolvedAudioSource(
  raw: unknown,
  fallback: Pick<GameTrack, "name" | "artists">
): ResolvedAudioSource | null {
  let value = raw
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw)
    } catch {
      // A legacy cache stores only a video ID. It must be resolved again.
      return null
    }
  }
  if (!value || typeof value !== "object") return null

  const candidate = value as Record<string, unknown>
  const videoId = typeof candidate.videoId === "string" ? candidate.videoId : ""
  if (!YOUTUBE_VIDEO_ID_PATTERN.test(videoId)) return null

  const sourceType = AUDIO_SOURCE_TYPES.includes(candidate.sourceType as TrackAudioSourceType)
    ? (candidate.sourceType as TrackAudioSourceType)
    : "unknown"
  const audioStartSeconds = validAudioStart(candidate.audioStartSeconds)
  const audioAnalysisStatus =
    candidate.audioAnalysisStatus === "approved" ||
    candidate.audioAnalysisStatus === "needs_review" ||
    candidate.audioAnalysisStatus === "failed"
      ? candidate.audioAnalysisStatus
      : undefined
  const audioFirstManifest =
    typeof candidate.audioFirstManifest === "boolean" ? candidate.audioFirstManifest : undefined

  return {
    videoId,
    sourceType,
    rawTitle:
      typeof candidate.rawTitle === "string" && candidate.rawTitle.trim()
        ? candidate.rawTitle
        : `${fallback.artists} - ${fallback.name}`,
    matchedTitle:
      typeof candidate.matchedTitle === "string" && candidate.matchedTitle.trim()
        ? candidate.matchedTitle
        : fallback.name,
    matchedArtists:
      typeof candidate.matchedArtists === "string" && candidate.matchedArtists.trim()
        ? candidate.matchedArtists
        : fallback.artists,
    ...(audioStartSeconds === undefined ? {} : { audioStartSeconds }),
    ...(audioFirstManifest === undefined ? {} : { audioFirstManifest }),
    ...(audioAnalysisStatus === undefined ? {} : { audioAnalysisStatus }),
    audioStartVerified: isApprovedAudioStart(
      audioStartSeconds,
      audioAnalysisStatus,
      audioFirstManifest
    ),
  }
}

export function serializeResolvedAudioSource(source: ResolvedAudioSource) {
  return JSON.stringify(source)
}

export function getTrackPlaybackKey(track?: GameTrack) {
  if (!track) return null
  const videoId = track.videoId || (isYoutubeTrack(track) ? track.uri.replace(/^youtube:/, "") : "")
  return [track.uri, videoId].join("|")
}

export async function resolveFallback(
  track: GameTrack,
  excludeVideoIds: readonly string[],
  signal: AbortSignal
) {
  const params = new URLSearchParams({ title: track.name, artists: track.artists })
  for (const id of excludeVideoIds) params.append("excludeVideoId", id)
  const response = await fetch("/api/youtube/search?" + params, { signal })
  if (!response.ok) throw new Error("Fallback unavailable")
  const source = parseResolvedAudioSource(await response.json(), track)
  if (!source || excludeVideoIds.includes(source.videoId)) throw new Error("No alternative source")
  return source
}
