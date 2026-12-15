import { published, usePublished } from "@/features/catalog/published"
import { asGameTrack } from "@/features/catalog/manifest"
import { CURATED_SONG_SEEDS, type CuratedSongSeed } from "@/lib/curated-song-seeds"
import { CURATED_TRACK_ANALYSIS, type CuratedTrackAnalysis } from "@/lib/curated-track-analysis"
import { CURATED_TRACK_DIFFICULTY } from "@/lib/curated-track-difficulty"
import { getMediumPool, selectCalibratedTracks } from "@/lib/calibrated-selection"
import { hasApprovedAudioStart, type GameTrack, type TrackGenre } from "@/lib/tracks"

const CURATED_GENRES: TrackGenre[] = ["vpop", "usuk", "rap"]
const DAILY_SOURCE_TYPES = new Set(["official_audio", "lyric_video", "music_video"])
export const MEDIUM_POOL_TARGET = 10
const mediumPoolWarnings = new Set<TrackGenre>()

export const DAILY_GENRE_TARGETS: Record<TrackGenre, number> = {
  usuk: 1,
  vpop: 1,
  rap: 1,
}

export function getUtcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10)
}

export function resolveAudioStartSeconds(analysis?: CuratedTrackAnalysis) {
  if (!analysis || analysis.status !== "approved") return null
  const value = analysis.manualAudioStartSeconds ?? analysis.detectedAudioStartSeconds
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null
}

function youtubeTrack(seed: CuratedSongSeed): GameTrack {
  const analysis = CURATED_TRACK_ANALYSIS[seed.id]
  const audioStartSeconds = resolveAudioStartSeconds(analysis)
  const audioFirstManifest =
    analysis?.audioFirst === true ||
    Boolean(analysis?.reason?.toLowerCase().includes("audio-first"))
  const dailyEligible =
    audioStartSeconds !== null && (audioStartSeconds !== 0 || audioFirstManifest)

  return {
    source: "youtube",
    uri: `youtube:${seed.videoId}`,
    videoId: seed.videoId,
    name: seed.name,
    artists: seed.artists,
    duration_ms: 0,
    albumImage: `https://i.ytimg.com/vi/${seed.videoId}/hqdefault.jpg`,
    preview_url: null,
    genre: seed.genre,
    genreEvidence: "allowlist",
    genreConfidence: 1,
    challengeId: seed.id,
    dailyEligible,
    sourceType: seed.sourceType,
    lyricsSnippets: seed.lyricsSnippets,
    ...(audioStartSeconds !== null ? { audioStartSeconds } : {}),
    ...(audioStartSeconds === 0 ? { audioFirstManifest } : {}),
    ...(analysis
      ? { audioAnalysisStatus: analysis.status, audioStartConfidence: analysis.confidence }
      : {}),
  }
}

export const CURATED_TRACKS: GameTrack[] = usePublished
  ? published.map(asGameTrack)
  : CURATED_SONG_SEEDS.map(youtubeTrack)

export function assertCuratedCatalogContract(tracks: readonly GameTrack[] = CURATED_TRACKS) {
  if (tracks.length === 0) {
    throw new Error("Curated catalog must not be empty.")
  }

  const uris = tracks.map((track) => track.uri)
  if (new Set(uris).size !== uris.length) {
    throw new Error("Curated catalog contains duplicate track URIs.")
  }

  for (const genre of CURATED_GENRES) {
    const genreTracks = tracks.filter((track) => track.genre === genre)
    if (genreTracks.length < 5) {
      throw new Error(`Curated catalog needs at least five ${genre} tracks.`)
    }

    const lyricTracks = genreTracks.filter(
      (track) => Array.isArray(track.lyricsSnippets) && track.lyricsSnippets.length > 0
    )
    if (lyricTracks.length < 2) {
      throw new Error(`Curated catalog needs at least two lyric-ready ${genre} tracks.`)
    }

    const mediumAudioTracks = getMediumPool(tracks, "audio", genre, CURATED_TRACK_DIFFICULTY)
    if (
      mediumAudioTracks.length < 5 ||
      new Set(mediumAudioTracks.map((t) => t.artists.trim().toLowerCase())).size < 5
    ) {
      throw new Error(`Curated catalog needs at least five Medium ${genre} tracks.`)
    }
    if (
      mediumAudioTracks.length < MEDIUM_POOL_TARGET &&
      !mediumPoolWarnings.has(genre) &&
      (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "production")
    ) {
      mediumPoolWarnings.add(genre)
      console.warn(
        `[Catalog] Medium ${genre} pool has ${mediumAudioTracks.length} tracks; target is ${MEDIUM_POOL_TARGET}.`
      )
    }
    const mediumLyricTracks = getMediumPool(tracks, "lyrics", genre, CURATED_TRACK_DIFFICULTY)
    if (mediumLyricTracks.length < 2) {
      throw new Error(`Curated catalog needs enough Medium lyric-ready ${genre} tracks.`)
    }
  }

  const dailyEligible = tracks.filter(
    (track) =>
      track.dailyEligible === true &&
      track.audioAnalysisStatus === "approved" &&
      hasApprovedAudioStart(track) &&
      DAILY_SOURCE_TYPES.has(track.sourceType || "")
  )
  for (const genre of CURATED_GENRES) {
    const mediumDaily = getMediumPool(tracks, "audio", genre, CURATED_TRACK_DIFFICULTY).filter(
      (track) => dailyEligible.includes(track)
    )
    if (mediumDaily.length < DAILY_GENRE_TARGETS[genre]) {
      throw new Error(`Curated catalog has no approved Daily track for ${genre}.`)
    }
  }
}

assertCuratedCatalogContract(CURATED_TRACKS)

export function selectDailyTracks(
  dateKey = getUtcDateKey(),
  tracks = CURATED_TRACKS,
  history: readonly GameTrack[][] = []
) {
  const selected = (Object.keys(DAILY_GENRE_TARGETS) as TrackGenre[]).flatMap((genre) => {
    const target = DAILY_GENRE_TARGETS[genre]
    const pool = tracks.filter(
      (track) =>
        track.dailyEligible === true &&
        track.audioAnalysisStatus === "approved" &&
        hasApprovedAudioStart(track) &&
        DAILY_SOURCE_TYPES.has(track.sourceType || "") &&
        track.genre === genre
    )
    let fresh = getMediumPool(pool, "audio", genre)
    // Newest first. Relax only the oldest exclusions if needed.
    for (const previous of history) {
      const recent = new Set(previous.map((track) => track.challengeId || track.uri))
      const remaining = fresh.filter((track) => !recent.has(track.challengeId || track.uri))
      if (remaining.length < target) break
      fresh = remaining
    }
    return selectCalibratedTracks({
      tracks: fresh,
      mode: "audio",
      genre,
      count: target,
      seed: `${dateKey}-${genre}`,
      profiles: CURATED_TRACK_DIFFICULTY,
      requireUniqueArtists: true,
    })
  })

  if (new Set(selected.map((track) => track.uri)).size !== selected.length) {
    throw new Error("Daily challenge selection contains duplicate track URIs.")
  }
  return selected
}

export function getLyricsModeTracks() {
  return getMediumPool(CURATED_TRACKS, "lyrics", undefined, CURATED_TRACK_DIFFICULTY).filter(
    (track) => track.lyricsSnippets && track.lyricsSnippets.length > 0
  )
}

export { selectCalibratedTracks }
