"use client"

import { ThemeToggle } from "@/components/theme-toggle"
import type React from "react"
import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { browserStorage as storage } from "@/infrastructure/storage/browser"
import { startRun } from "@/features/session/run-repository"
import { captureProductEvent, getRunAnalyticsContext } from "@/lib/analytics"
import { createGameSession } from "@/lib/game-session"
import { readResumableGameSession } from "@/lib/resumable-session"
import { normalizeTracks, type GameTrack } from "@/lib/tracks"
import {
  hasLoadedPlaylistSelection,
  normalizeRecentYouTubePlaylists,
  type RecentYouTubePlaylist,
} from "@/lib/playlist-selection"
import { extractYouTubePlaylistId, isYouTubePlaylistInput } from "@/lib/youtube"
import { fetchWithTimeout } from "@/lib/request-timeout"
import { ArrowLeft, Play, Trash2, ListMusic, Loader2 } from "lucide-react"
import { HowToPlay } from "@/components/songless"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

class PlaylistLoadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "PlaylistLoadError"
  }
}

async function readPlaylistLoadError(response: Response, fallback: string) {
  try {
    const payload = await response.json()
    if (payload && typeof payload === "object") {
      const message =
        typeof (payload as { error?: unknown }).error === "string"
          ? (payload as { error: string }).error
          : fallback
      return new PlaylistLoadError(message)
    }
  } catch {
    // The generic message below is safer than exposing a provider HTML error.
  }
  return new PlaylistLoadError(fallback)
}

export default function PlaylistPage() {
  const [playlistInput, setPlaylistInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [loadingPlaylistName, setLoadingPlaylistName] = useState<string | null>(null)
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null)
  const [matchSummary, setMatchSummary] = useState("")
  const [loadedPlaylistName, setLoadedPlaylistName] = useState<string | null>(null)
  const [loadedPlaylistSource, setLoadedPlaylistSource] = useState<"youtube" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shuffleEnabled, setShuffleEnabled] = useState(false)
  const [trackCount, setTrackCount] = useState<string>("20")
  const [recentPlaylists, setRecentPlaylists] = useState<RecentYouTubePlaylist[]>([])
  const [showReplaceConfirm, setShowReplaceConfirm] = useState(false)
  const loadRequestIdRef = useRef(0)
  const loadAbortControllerRef = useRef<AbortController | null>(null)
  const router = useRouter()
  const [tracks, setTracks] = useState<GameTrack[]>([])
  const hasLoadedPlaylist = hasLoadedPlaylistSelection(activePlaylistId, tracks)

  // Load recent playlists on mount
  useEffect(() => {
    const saved = storage.getItem("recent_playlists")
    let parsedRecent: RecentYouTubePlaylist[] = []
    if (saved) {
      try {
        parsedRecent = normalizeRecentYouTubePlaylists(JSON.parse(saved))
        setRecentPlaylists(parsedRecent)
        // Persist the migration so old Spotify entries do not reappear on a
        // later visit or get selected by another route.
        storage.setItem("recent_playlists", JSON.stringify(parsedRecent))
      } catch (e) {
        console.error("Error parsing recent playlists:", e)
      }
    }
    return () => {
      loadAbortControllerRef.current?.abort()
    }
  }, [])

  const clearLoadedPlaylist = () => {
    setTracks([])
    setActivePlaylistId(null)
    setLoadedPlaylistName(null)
    setLoadedPlaylistSource(null)
  }

  const parsePlaylistInput = (input: string) => {
    const trimmed = input.trim()
    if (!trimmed) return null
    return isYouTubePlaylistInput(trimmed) && extractYouTubePlaylistId(trimmed)
      ? { value: trimmed }
      : null
  }

  const loadPlaylistById = async (input: string) => {
    const parsedInput = parsePlaylistInput(input)
    const requestId = ++loadRequestIdRef.current
    loadAbortControllerRef.current?.abort()

    if (!parsedInput) {
      clearLoadedPlaylist()
      setLoading(false)

      setLoadingPlaylistName(null)
      loadAbortControllerRef.current = null
      setError("Enter a valid YouTube playlist URL or playlist ID.")
      return
    }

    const controller = new AbortController()
    loadAbortControllerRef.current = controller
    clearLoadedPlaylist()
    setLoading(true)

    setError(null)

    // Try to use an existing name from recent playlists as a hint while loading
    const lookupId = extractYouTubePlaylistId(input) || input.trim()
    const knownName = recentPlaylists.find((p) => p.id === lookupId)?.name ?? null
    setLoadingPlaylistName(knownName)

    try {
      let data: GameTrack[] = []
      let playlistName = `YouTube Playlist #${extractYouTubePlaylistId(parsedInput.value)}`

      const response = await fetchWithTimeout(
        `/api/youtube/playlist?url=${encodeURIComponent(parsedInput.value)}`,
        { signal: controller.signal },
        20_000
      )

      if (!response.ok) {
        throw await readPlaylistLoadError(response, "Failed to fetch YouTube playlist")
      }

      const payload = await response.json()
      if (!Array.isArray(payload)) throw new Error("Playlist response was malformed.")
      data = normalizeTracks(payload)
      const nameHeader = response.headers.get("x-playlist-name")
      if (nameHeader) {
        try {
          playlistName = decodeURIComponent(nameHeader)
        } catch {
          // Keep the provider/id fallback when a header is malformed.
        }
      }

      if (requestId !== loadRequestIdRef.current || controller.signal.aborted) return
      if (data.length === 0) {
        setError(
          "No playable tracks were found in this playlist. Try another playlist with available tracks."
        )
        return
      }

      // Preview stays local until Start.
      setTracks(data)
      // Save to recent playlists in storage
      const saved = storage.getItem("recent_playlists")
      let recent: RecentYouTubePlaylist[] = []
      if (saved) {
        try {
          recent = normalizeRecentYouTubePlaylists(JSON.parse(saved))
        } catch {
          // A corrupt recent-playlist list should not invalidate a fresh load.
        }
      }
      const normalizedInput = extractYouTubePlaylistId(input) || input.trim()
      recent = recent.filter((p) => p.id !== normalizedInput && p.id !== input.trim())
      recent.unshift({
        id: normalizedInput,
        name: playlistName,
        loadedAt: Date.now(),
        trackCount: data.length,
        source: "youtube",
      })
      recent = recent.slice(0, 6) // Keep last 6
      storage.setItem("recent_playlists", JSON.stringify(recent))
      setRecentPlaylists(recent)
      setActivePlaylistId(normalizedInput)
      const scanned = Number(response.headers.get("x-playlist-scanned"))
      setMatchSummary(
        scanned && scanned !== data.length
          ? data.length +
              " playable " +
              (data.length === 1 ? "song" : "songs") +
              " from " +
              scanned +
              " entries." +
              (response.headers.get("x-playlist-truncated") === "true"
                ? " Only the first 200 entries were checked."
                : "")
          : data.length + (data.length === 1 ? " playable song" : " playable songs")
      )
      setLoadedPlaylistName(playlistName)
      setLoadedPlaylistSource("youtube")
      setTrackCount(data.length > 5 ? "5" : "all")
    } catch (error) {
      if (controller.signal.aborted || requestId !== loadRequestIdRef.current) return
      console.error("Error fetching playlist:", error)
      clearLoadedPlaylist()
      const message = error instanceof Error ? error.message : "Error fetching playlist"
      if (error instanceof PlaylistLoadError && /^YouTube access is not configured/.test(message)) {
        setError("Playlist import is unavailable. Try Daily or Genre practice.")
      } else if (
        error instanceof PlaylistLoadError &&
        /^YouTube request limit reached/.test(message)
      ) {
        setError("YouTube request limit reached. Please try later.")
      } else if (
        error instanceof PlaylistLoadError &&
        /^No approved tracks matched/.test(message)
      ) {
        setError(
          "No songs from this playlist matched the approved catalog. Try a different playlist."
        )
      } else if (/could not be found|not found|404/i.test(message)) {
        setError("This playlist could not be found. Check the link and try again.")
      } else if (/private or unavailable/i.test(message)) {
        setError("This playlist is private or unavailable. Check the link and try again.")
      } else if (/network|fetch failed|failed to fetch|timed out|timeout|provider/i.test(message)) {
        setError("Could not reach the playlist provider. Check your connection and try again.")
      } else {
        setError("Could not load this playlist. Check the link and try again.")
      }
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setLoading(false)

        setLoadingPlaylistName(null)
        loadAbortControllerRef.current = null
      }
    }
  }

  const handleDeleteRecentPlaylist = (playlistId: string) => {
    const saved = storage.getItem("recent_playlists")
    if (saved) {
      try {
        const recent = normalizeRecentYouTubePlaylists(JSON.parse(saved)).filter(
          (playlist) => playlist.id !== playlistId
        )
        storage.setItem("recent_playlists", JSON.stringify(recent))
        setRecentPlaylists(recent)
      } catch (err) {
        console.error("Error deleting recent playlist:", err)
      }
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading || hasLoadedPlaylist || !playlistInput.trim()) return
    await loadPlaylistById(playlistInput)
  }

  const launchPlaylistRun = () => {
    if (!hasLoadedPlaylist || !activePlaylistId) return
    let processedTracks = [...tracks]

    // 1. Shuffle first if enabled
    if (shuffleEnabled) {
      for (let i = processedTracks.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[processedTracks[i], processedTracks[j]] = [processedTracks[j], processedTracks[i]]
      }
    }

    // 2. Slice to chosen track count
    if (trackCount !== "all") {
      const limit = parseInt(trackCount)
      if (!isNaN(limit)) {
        processedTracks = processedTracks.slice(0, limit)
      }
    }

    const playlistId = activePlaylistId
    const session = createGameSession({
      kind: "playlist",
      playbackMode: "audio",
      id: playlistId,
      playlistSource: "youtube",
    })
    startRun(storage, session, processedTracks)
    captureProductEvent({
      name: "run_started",
      properties: {
        ...getRunAnalyticsContext(session),
        totalTracks: processedTracks.length,
      },
    })
    router.push("/game")
  }

  const start = () => {
    if (!hasLoadedPlaylist || !activePlaylistId) return

    const resumable = readResumableGameSession(storage)
    if (resumable) {
      setShowReplaceConfirm(true)
      return
    }
    launchPlaylistRun()
  }
  const count = trackCount === "all" ? tracks.length : Number(trackCount)
  return (
    <main className="play-shell wide-shell">
      <header className="brandbar">
        <button className="simple-link" onClick={() => router.push("/")}>
          <ArrowLeft size={18} /> Home
        </button>
        <h1>Your playlist</h1>
        <nav>
          <HowToPlay />
          <ThemeToggle />
        </nav>
      </header>
      <div className="playlist-layout">
        <section className="play-surface">
          <span className="mode-icon sky">
            <ListMusic />
          </span>
          <h2 className="mode-title">Play from YouTube</h2>
          <p className="hint">
            Paste a public playlist link. We’ll check up to 200 videos for songs you can play.
          </p>
          <form className="playlist-form" onSubmit={handleSubmit}>
            <label htmlFor="playlist-input">Playlist link or ID</label>
            <div className="answer-line">
              <input
                id="playlist-input"
                type="text"
                placeholder="https://www.youtube.com/playlist?list=..."
                value={playlistInput}
                onChange={(e) => {
                  setPlaylistInput(e.target.value)
                  clearLoadedPlaylist()
                  setError(null)
                }}
                disabled={loading}
              />
            </div>
            {error && (
              <p className="warning" data-testid="playlist-load-error" role="alert">
                {error}
              </p>
            )}
            {!hasLoadedPlaylist && (
              <button
                className="primary"
                data-testid="load-playlist"
                type="submit"
                disabled={loading || !playlistInput.trim()}
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" /> Checking{" "}
                    {loadingPlaylistName || "songs"}…
                  </>
                ) : (
                  "Find songs"
                )}
              </button>
            )}
          </form>
          {hasLoadedPlaylist && (
            <section className="playlist-ready" data-testid="playlist-loaded">
              <small data-testid="loaded-playlist-source" className="hint">
                {loadedPlaylistSource === "youtube" ? "YouTube" : ""}
              </small>
              <h3 data-testid="loaded-playlist-name">{loadedPlaylistName}</h3>
              <p className="hint">
                {matchSummary ||
                  tracks.length + (tracks.length === 1 ? " playable song" : " playable songs")}
              </p>
              <fieldset>
                <legend>Songs per game</legend>
                <div className="choices">
                  {["5", "10", "20", "50", "all"]
                    .filter((v) => v === "all" || Number(v) < tracks.length)
                    .map((v) => (
                      <button
                        type="button"
                        key={v}
                        className="secondary"
                        aria-pressed={v === trackCount}
                        onClick={() => setTrackCount(v)}
                      >
                        {v === "all" ? "All (" + tracks.length + ")" : v}
                      </button>
                    ))}
                </div>
              </fieldset>
              <label className="answer-line">
                <input
                  type="checkbox"
                  checked={shuffleEnabled}
                  onChange={(e) => setShuffleEnabled(e.target.checked)}
                />
                Shuffle songs
              </label>
              <button
                className="primary"
                data-testid="start-playlist-game"
                disabled={loading}
                onClick={start}
              >
                <Play size={17} fill="currentColor" />
                Play {count} {count === 1 ? "song" : "songs"}
              </button>
            </section>
          )}
        </section>
        <aside>
          {hasLoadedPlaylist && (
            <section className="play-surface song-results playlist-preview">
              <h2>Playable songs</h2>
              <ol>
                {tracks.map((track, i) => (
                  <li className="track-row" key={i}>
                    <span className="order">{i + 1}</span>
                    <span>
                      <strong>{track.name}</strong>
                      <small>{track.artists}</small>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {!hasLoadedPlaylist && !recentPlaylists.length && (
            <div className="play-surface playlist-guide">
              <h2>How it works</h2>
              <ol>
                <li>
                  <span className="order">1</span>Open a public playlist on YouTube and copy its
                  share link.
                </li>
                <li>
                  <span className="order">2</span>Paste the link here to find playable songs.
                </li>
                <li>
                  <span className="order">3</span>Choose how many to play and shuffle for a
                  surprise.
                </li>
              </ol>
            </div>
          )}
          {recentPlaylists.length > 0 && (
            <>
              <h2 className="mode-title">Recent playlists</h2>
              <section className="mode-list">
                {recentPlaylists.map((p) => (
                  <div key={p.id} className="helper-row recent">
                    <button
                      className="mode-row"
                      disabled={loading}
                      onClick={() => {
                        setPlaylistInput(p.id)
                        void loadPlaylistById(p.id)
                      }}
                    >
                      <span>
                        <strong>{p.name}</strong>
                        <small>YouTube{p.trackCount ? " · " + p.trackCount + " songs" : ""}</small>
                      </span>
                    </button>
                    <button
                      className="simple-link"
                      disabled={loading}
                      aria-label={"Remove " + p.name}
                      onClick={() => handleDeleteRecentPlaylist(p.id)}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                ))}
              </section>
            </>
          )}
        </aside>
      </div>
      <AlertDialog open={showReplaceConfirm} onOpenChange={setShowReplaceConfirm}>
        <AlertDialogContent className="music-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Start a new run?</AlertDialogTitle>
            <AlertDialogDescription>
              Starting this playlist will discard your current saved progress.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="secondary">Keep current run</AlertDialogCancel>
            <AlertDialogAction
              className="primary"
              onClick={() => {
                setShowReplaceConfirm(false)
                launchPlaylistRun()
              }}
            >
              Start new run
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
