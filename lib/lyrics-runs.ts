import { CURATED_TRACKS } from "@/lib/curated-tracks"
import { CURATED_TRACK_DIFFICULTY } from "@/lib/curated-track-difficulty"
import { getEligibleLyricsSnippetIndices, selectLyricsSnippetIndex } from "@/lib/lyrics-clues"
import { selectCalibratedTracks, shuffleTracks } from "@/lib/calibrated-selection"
import {
  getTrackDifficultyKey,
  type DifficultyManifest,
  type TrackDifficultyProfile,
} from "@/lib/track-difficulty"
import type { GameTrack, TrackGenre } from "@/lib/tracks"

export const LYRICS_RECENT_STORAGE_KEY = "songless_lyrics_recent_v1"
const MAX_RECENT_LYRICS_TRACKS = 256
const LYRICS_RUN_SIZE = 5

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

interface SelectLyricsRunTracksOptions {
  runId: string
  size?: number
  recentTrackIds?: string[]
  tracks?: GameTrack[]
}

export function getLyricsTrackId(track: GameTrack) {
  return getTrackDifficultyKey(track)
}

function buildCompatibilityManifest(tracks: readonly GameTrack[]): DifficultyManifest {
  return Object.fromEntries(
    tracks.map((track) => {
      const trackKey = getTrackDifficultyKey(track)
      const profile: TrackDifficultyProfile = {
        trackKey,
        cohort: "global_mixed",
        audioBand: "medium",
        lyricsBand: "medium",
        calibrationStatus: "editorial",
        observations: 0,
        firstAttemptRate: 0,
        solveByAttempt4Rate: 0,
        failRate: 0,
        medianAttempt: null,
        recognitionWindow: {
          startSeconds: track.audioStartSeconds ?? 0,
          hasVocal: true,
          titleLeak: false,
          reason: "Explicit test or imported pool compatibility profile.",
        },
      }
      return [trackKey, profile]
    })
  )
}

export function selectLyricsRunTracks({
  runId,
  size = LYRICS_RUN_SIZE,
  recentTrackIds = [],
  tracks = CURATED_TRACKS,
}: SelectLyricsRunTracksOptions) {
  if (size !== LYRICS_RUN_SIZE) {
    throw new Error(`Lyrics Quick Mix requires exactly ${LYRICS_RUN_SIZE} tracks.`)
  }

  const recentIds = [...new Set(recentTrackIds)]
  const genres = shuffleTracks<TrackGenre>(["vpop", "usuk", "rap"], runId + ":genre-mix")
  // Give the single slot to the genre most represented over the last two games.
  // In three rounds each genre gets five songs, including across replays.
  const lastTwo = new Set(recentIds.slice(-2 * LYRICS_RUN_SIZE))
  const appearances = (genre: TrackGenre) =>
    tracks.filter((t) => t.genre === genre && lastTwo.has(getLyricsTrackId(t))).length
  genres.sort((a, b) => appearances(b) - appearances(a))

  const profiles =
    tracks === CURATED_TRACKS ? CURATED_TRACK_DIFFICULTY : buildCompatibilityManifest(tracks)

  const artists = new Set<string>()
  const selected = genres.flatMap((genre, index) => {
    const chosen = selectCalibratedTracks({
      avoidArtists: artists,
      tracks,
      mode: "lyrics",
      genre,
      count: index === 0 ? 1 : 2,
      seed: `${runId}:${genre}`,
      recentTrackKeys: recentIds,
      profiles,
    })
    for (const track of chosen)
      for (const a of track.artists.split(/,\s*/)) artists.add(a.toLowerCase())
    return chosen
  })

  return shuffleTracks(selected, `${runId}:lyrics-order`)
}

export function readRecentLyricsTrackIds(storage: StorageLike) {
  const raw = storage.getItem(LYRICS_RECENT_STORAGE_KEY)
  if (!raw) return []

  try {
    const parsed: unknown = JSON.parse(raw)
    if (
      Array.isArray(parsed) &&
      parsed.every((trackId) => typeof trackId === "string" && trackId.length > 0)
    ) {
      return parsed.slice(-MAX_RECENT_LYRICS_TRACKS)
    }
  } catch {
    // Corrupt recent history is cleared below.
  }

  storage.removeItem(LYRICS_RECENT_STORAGE_KEY)
  return []
}

export function rememberLyricsRun(storage: StorageLike, tracks: GameTrack[]) {
  const selectedIds = tracks.map(getLyricsTrackId)
  const selectedSet = new Set(selectedIds)
  const previousIds = readRecentLyricsTrackIds(storage).filter(
    (trackId) => !selectedSet.has(trackId)
  )
  const nextIds = [...previousIds, ...selectedIds].slice(-MAX_RECENT_LYRICS_TRACKS)
  storage.setItem(LYRICS_RECENT_STORAGE_KEY, JSON.stringify(nextIds))
  return nextIds
}

// Freeze a single snippet into the run snapshot. A reload must never roll a
// different clue, and the next encounter should use another eligible passage.
export function rotateLyricsSnippets(storage: StorageLike, tracks: GameTrack[], runId: string) {
  const key = "songless_lyrics_passages_v1"
  const last = new Map<string, number>()
  try {
    const saved: unknown = JSON.parse(storage.getItem(key) ?? "[]")
    if (Array.isArray(saved))
      for (const pair of saved) {
        if (Array.isArray(pair) && typeof pair[0] === "string" && Number.isInteger(pair[1]))
          last.set(pair[0], pair[1])
      }
  } catch {
    /* Invalid history can be rebuilt. */
  }
  const result = tracks.map((track) => {
    const id = getLyricsTrackId(track)
    const choices = getEligibleLyricsSnippetIndices(track)
    if (!choices.length) return track
    const prev = last.get(id)
    const next =
      prev !== undefined && choices.includes(prev)
        ? choices[(choices.indexOf(prev) + 1) % choices.length]
        : selectLyricsSnippetIndex(track, runId)
    last.delete(id)
    last.set(id, next)
    return { ...track, lyricsSnippets: [track.lyricsSnippets![next]] }
  })
  storage.setItem(key, JSON.stringify([...last].slice(-MAX_RECENT_LYRICS_TRACKS)))
  return result
}
