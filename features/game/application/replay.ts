import { browserStorage as storage } from "@/infrastructure/storage/browser"
import type { GameTrack } from "@/lib/tracks"
import { createRunId, type GameSessionMeta } from "@/lib/game-session"
import { readRecentGenreTrackKeys, selectGenrePracticeTracks } from "@/lib/genre-progress"
import { selectLyricsSnippetIndex } from "@/lib/lyrics-clues"
import { getTrackDifficultyKey } from "@/lib/track-difficulty"
import {
  getLyricsTrackId,
  readRecentLyricsTrackIds,
  selectLyricsRunTracks,
} from "@/lib/lyrics-runs"

export function createReplayRunId(session: GameSessionMeta, firstTrack?: GameTrack) {
  if (session.playbackMode !== "lyrics" || !firstTrack) return createRunId("replay")

  const currentSnippet = selectLyricsSnippetIndex(firstTrack, session.runId)
  for (let attempt = 1; attempt <= 100; attempt++) {
    const candidate = `${session.runId}-replay-${attempt}`
    if (selectLyricsSnippetIndex(firstTrack, candidate) !== currentSnippet) return candidate
  }
  return createRunId("replay")
}

export function createGenreReplay(
  session: GameSessionMeta & { kind: "genre"; genre: NonNullable<GameSessionMeta["genre"]> },
  currentTracks: GameTrack[]
) {
  const currentOrder = currentTracks.map((track) => track.uri).join("|")
  const recentTrackKeys = [
    ...readRecentGenreTrackKeys(storage, session.genre),
    ...currentTracks.map(getTrackDifficultyKey),
  ]
  for (let attempt = 1; attempt <= 100; attempt++) {
    const runId = `${session.runId}-replay-${attempt}`
    const tracks = selectGenrePracticeTracks(session.genre, runId, undefined, { recentTrackKeys })
    if (tracks.map((track) => track.uri).join("|") !== currentOrder) {
      return { runId, tracks }
    }
  }

  const runId = createRunId("genre-replay")
  return {
    runId,
    tracks: selectGenrePracticeTracks(session.genre, runId, undefined, { recentTrackKeys }),
  }
}

export function createLyricsReplay(session: GameSessionMeta, currentTracks: GameTrack[]) {
  const currentOrder = currentTracks.map(getLyricsTrackId).join("|")
  const recentTrackIds = [
    ...readRecentLyricsTrackIds(storage),
    ...currentTracks.map(getLyricsTrackId),
  ]

  for (let attempt = 1; attempt <= 100; attempt++) {
    const runId = `${session.runId}-replay-${attempt}`
    const tracks = selectLyricsRunTracks({ runId, recentTrackIds })
    if (tracks.map(getLyricsTrackId).join("|") !== currentOrder) {
      return { runId, tracks }
    }
  }

  const runId = createRunId("lyrics-replay")
  return {
    runId,
    tracks: selectLyricsRunTracks({ runId, recentTrackIds }),
  }
}
