import { getEligibleLyricsSnippetIndices } from "@/lib/lyrics-clues"
import { CURATED_TRACK_DIFFICULTY } from "@/lib/curated-track-difficulty"
import {
  getDifficultyBand,
  getDifficultyProfile,
  getTrackDifficultyKey,
  isRecognitionWindowApproved,
  type DifficultyManifest,
  type DifficultyMode,
} from "@/lib/track-difficulty"
import {
  hasApprovedAudioStart,
  isYoutubeTrack,
  type GameTrack,
  type TrackGenre,
} from "@/lib/tracks"

const AUDIO_SOURCE_TYPES = new Set(["official_audio", "lyric_video", "music_video"])

export interface SelectCalibratedTracksOptions {
  tracks: readonly GameTrack[]
  mode: DifficultyMode
  genre?: TrackGenre
  count: number
  seed: string
  recentTrackKeys?: readonly string[]
  profiles?: DifficultyManifest
  requireUniqueArtists?: boolean
  avoidArtists?: ReadonlySet<string>
}

export class MediumTrackPoolError extends Error {
  readonly mode: DifficultyMode
  readonly genre?: TrackGenre
  readonly requested: number
  readonly available: number

  constructor({
    mode,
    genre,
    requested,
    available,
  }: {
    mode: DifficultyMode
    genre?: TrackGenre
    requested: number
    available: number
  }) {
    const label = genre ? `${genre} ${mode}` : mode
    super(
      `Medium ${mode === "audio" ? "approved " : ""}${label} pool needs ${requested} tracks, but only ${available} are available.`
    )
    this.name = "MediumTrackPoolError"
    this.mode = mode
    this.genre = genre
    this.requested = requested
    this.available = available
  }
}

function hashString(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function seededRandom(seed: number) {
  let value = seed >>> 0
  return () => {
    value += 0x6d2b79f5
    let mixed = value
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffleTracks<T>(tracks: readonly T[], seed: string) {
  const random = seededRandom(hashString(seed))
  const copy = [...tracks]
  for (let index = copy.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]]
  }
  return copy
}

function normalizeIdentity(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function artistIdentity(track: GameTrack) {
  return normalizeIdentity(track.artists)
}

function trackIdentity(track: GameTrack) {
  return `${getTrackDifficultyKey(track)}::${normalizeIdentity(track.name)}::${artistIdentity(track)}`
}

function isEligible(
  track: GameTrack,
  options: SelectCalibratedTracksOptions,
  profiles: DifficultyManifest
) {
  if (options.mode === "audio" && !isYoutubeTrack(track) && track.source !== "clip") return false
  if (!AUDIO_SOURCE_TYPES.has(track.sourceType || "")) return false
  if (options.genre && track.genre !== options.genre) return false
  if (options.genre && track.genreEvidence !== "provider" && track.genreEvidence !== "allowlist") {
    return false
  }

  const profile = getDifficultyProfile(track, profiles)
  if (profile?.calibrationStatus === "unrated") return false
  if (getDifficultyBand(profile, options.mode) !== "medium") return false
  if (!isRecognitionWindowApproved(profile)) return false

  if (options.mode === "lyrics") {
    return getEligibleLyricsSnippetIndices(track).length > 0
  }

  return hasApprovedAudioStart(track)
}

/**
 * Selects only reviewed Medium tracks. There is intentionally no fallback to
 * Easy/Hard: a shortage is surfaced as a contract error so Daily cannot drift
 * away from the promised difficulty.
 */
export function selectCalibratedTracks(options: SelectCalibratedTracksOptions) {
  if (!Number.isInteger(options.count) || options.count < 1) {
    throw new Error("Calibrated track selection requires a positive count.")
  }
  if (!options.seed.trim()) throw new Error("Calibrated track selection requires a seed.")

  const profiles = options.profiles ?? CURATED_TRACK_DIFFICULTY
  const deduped = new Map<string, GameTrack>()
  const seenUris = new Set<string>()
  for (const track of options.tracks) {
    if (!isEligible(track, options, profiles)) continue
    if (seenUris.has(track.uri)) continue
    seenUris.add(track.uri)
    const identity = trackIdentity(track)
    if (!deduped.has(identity)) deduped.set(identity, track)
  }

  const eligible = [...deduped.values()]
  if (eligible.length < options.count) {
    throw new MediumTrackPoolError({
      mode: options.mode,
      genre: options.genre,
      requested: options.count,
      available: eligible.length,
    })
  }

  // History is oldest first. Shuffle breaks ties for unplayed songs; selecting
  // at random from an exhausted pool used to replay half the previous round.
  const recent = new Map(options.recentTrackKeys?.map((key, i) => [key, i]))
  const age = (track: GameTrack) => recent.get(getTrackDifficultyKey(track)) ?? -1
  const overlap = (track: GameTrack) =>
    Number(track.artists.split(/,\s*/).some((a) => options.avoidArtists?.has(a.toLowerCase())))
  const ordered = shuffleTracks(eligible, options.seed)
  if (recent.size || options.avoidArtists?.size) {
    ordered.sort(
      (a, b) =>
        Number(age(a) >= 0) - Number(age(b) >= 0) || overlap(a) - overlap(b) || age(a) - age(b)
    )
  }

  const selected: GameTrack[] = []
  const selectedIdentities = new Set<string>()
  const selectedArtists = new Set<string>()
  for (const track of ordered) {
    if (selected.length >= options.count) break
    const identity = trackIdentity(track)
    if (selectedIdentities.has(identity)) continue
    const artist = artistIdentity(track)
    if (selectedArtists.has(artist)) continue
    selected.push(track)
    selectedIdentities.add(identity)
    selectedArtists.add(artist)
  }

  if (options.requireUniqueArtists && selected.length < options.count) {
    throw new MediumTrackPoolError({
      mode: options.mode,
      genre: options.genre,
      requested: options.count,
      available: selected.length,
    })
  }

  // If the pool has fewer unique artists than the requested count, fill the
  // remaining slots deterministically. We only repeat an artist when there is
  // no distinct artist left, preserving the no-repeat preference.
  for (const track of ordered) {
    if (selected.length >= options.count) break
    const identity = trackIdentity(track)
    if (selectedIdentities.has(identity)) continue
    selected.push(track)
    selectedIdentities.add(identity)
  }

  return selected
}

export function getMediumPool(
  tracks: readonly GameTrack[],
  mode: DifficultyMode,
  genre?: TrackGenre,
  profiles: DifficultyManifest = CURATED_TRACK_DIFFICULTY
) {
  return tracks.filter((track) =>
    isEligible(track, { tracks, mode, genre, count: 1, seed: "pool" }, profiles)
  )
}
