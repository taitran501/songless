"use client"

import { ThemeToggle } from "@/components/theme-toggle"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { BarChart3, CalendarDays, ChevronRight, ListMusic, Loader2, Mic2, Play } from "lucide-react"
import { Brand, HowToPlay, Vinyl } from "@/components/songless"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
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
import { browserStorage as storage } from "@/infrastructure/storage/browser"
import { LYRICS_DISCOVERY, fetchLyricsMix } from "@/features/game/application/lyrics-discovery"
import { nextMix, useDiscovery } from "@/features/game/application/use-discovery"
import { GenrePicker } from "@/features/game/components/discovery-section"
import { startRun } from "@/features/session/run-repository"
import { captureProductEvent, getRunAnalyticsContext } from "@/lib/analytics"
import { getUtcDateKey } from "@/lib/curated-tracks"
import { parseDailyResponse } from "@/lib/daily-response"
import { fetchWithTimeout } from "@/lib/request-timeout"
import {
  EMPTY_DAILY_PROGRESS,
  getRecentDailyDays,
  readDailyProgress,
  type DailyProgressState,
} from "@/lib/daily-progress"
import { createGameSession } from "@/lib/game-session"
import {
  EMPTY_GENRE_PROGRESS,
  readGenreProgress,
  readRecentGenreTrackKeys,
  rememberGenreRun,
  selectGenrePracticeTracks,
  type GenreProgressRecord,
} from "@/lib/genre-progress"
import {
  readRecentLyricsTrackIds,
  rotateLyricsSnippets,
  rememberLyricsRun,
  selectLyricsRunTracks,
} from "@/lib/lyrics-runs"
import {
  discardResumableGameSession,
  readResumableGameSession,
  type ResumableGameSession,
} from "@/lib/resumable-session"
import type { TrackGenre } from "@/lib/tracks"

const GENRES: TrackGenre[] = ["vpop", "usuk", "rap"]
const GENRE_LABELS: Record<TrackGenre, string> = {
  vpop: "VPop",
  usuk: "USUK",
  rap: "Rap",
}
function emptyGenreProgress() {
  return Object.fromEntries(GENRES.map((genre) => [genre, EMPTY_GENRE_PROGRESS])) as Record<
    TrackGenre,
    GenreProgressRecord
  >
}

export default function HomePage() {
  const router = useRouter()
  const [genreProgress, setGenreProgress] =
    useState<Record<TrackGenre, GenreProgressRecord>>(emptyGenreProgress)
  const [dailyProgress, setDailyProgress] = useState<DailyProgressState>(EMPTY_DAILY_PROGRESS)
  const [resumable, setResumable] = useState<ResumableGameSession | null>(null)
  const [confirmIntent, setConfirmIntent] = useState<"discard" | "start" | null>(null)
  const pendingStartRef = useRef<(() => void) | null>(null)
  const homeViewedRef = useRef(false)
  // The Home route is statically prerendered even though it is a client
  // component. Keep the first render identical on the server and client, then
  // derive the UTC calendar once the browser has mounted.
  const [todayDateKey, setTodayDateKey] = useState<string | null>(null)
  const todayDailyRecord = todayDateKey
    ? (dailyProgress.history.find((record) => record.dateKey === todayDateKey) ?? null)
    : null
  const recentDailyDays = todayDateKey ? getRecentDailyDays(todayDateKey, dailyProgress) : []
  const todayDateLabel = todayDateKey
    ? new Date(`${todayDateKey}T00:00:00.000Z`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—"

  useEffect(() => {
    setTodayDateKey(getUtcDateKey())
    const savedRun = readResumableGameSession(storage)
    setGenreProgress(
      Object.fromEntries(
        GENRES.map((genre) => [genre, readGenreProgress(storage, genre)])
      ) as Record<TrackGenre, GenreProgressRecord>
    )
    setDailyProgress(readDailyProgress(storage))
    setResumable(savedRun)
    if (!homeViewedRef.current) {
      homeViewedRef.current = true
      captureProductEvent({ name: "home_viewed" })
    }
  }, [])

  const requestNewRun = (start: () => void) => {
    if (!resumable) {
      start()
      return
    }
    pendingStartRef.current = start
    setConfirmIntent("start")
  }

  const handleGuestPlay = () => router.push("/playlist")

  const continueRun = () => {
    if (!resumable) return
    captureProductEvent({
      name: "run_resumed",
      properties: {
        ...getRunAnalyticsContext(resumable.session),
        trackNumber: resumable.state.currentIndex + 1,
        stage: resumable.state.currentStage + 1,
        totalTracks: resumable.tracks.length,
      },
    })
    router.push("/game")
  }

  const confirmDiscard = () => {
    if (!resumable) return
    if (!pendingStartRef.current) {
      discardResumableGameSession(storage, resumable)
      setResumable(null)
    }
    setConfirmIntent(null)
    const pendingStart = pendingStartRef.current
    pendingStartRef.current = null
    pendingStart?.()
  }

  const [isDailyLoading, setIsDailyLoading] = useState(false)
  const [loadingLyrics, setLoadingLyrics] = useState(false)
  const busy = isDailyLoading || loadingLyrics
  const [dailyError, setDailyError] = useState<string | null>(null)
  const [modeSelectionError, setModeSelectionError] = useState<string | null>(null)

  const startDailyChallenge = async () => {
    const dateKey = getUtcDateKey()
    setIsDailyLoading(true)
    setDailyError(null)

    try {
      const res = await fetchWithTimeout(`/api/daily?date=${dateKey}`, {}, 20_000)
      if (!res.ok) {
        const payload = await res.json().catch(() => null)
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "Daily challenge is temporarily unavailable."
        )
      }
      const tracks = parseDailyResponse(await res.json(), dateKey)
      const playlistId = `daily-audio-${dateKey}`
      const session = createGameSession({
        kind: "daily",
        playbackMode: "audio",
        id: playlistId,
        dateKey,
      })

      startRun(storage, session, tracks)
      captureProductEvent({
        name: "run_started",
        properties: {
          ...getRunAnalyticsContext(session),
          totalTracks: tracks.length,
        },
      })
      router.push("/game")
    } catch (err) {
      console.warn("Failed to fetch dynamic daily:", err)
      setDailyError("Today’s songs couldn’t load. Try again or play a lyrics round below.")
    } finally {
      setIsDailyLoading(false)
    }
  }

  const startLyricsMode = () => {
    setModeSelectionError(null)
    try {
      const session = createGameSession({
        kind: "lyrics",
        playbackMode: "lyrics",
        id: "lyrics-quick-mix-v2",
      })
      const tracks = selectLyricsRunTracks({
        runId: session.runId,
        recentTrackIds: readRecentLyricsTrackIds(storage),
      })

      startRun(storage, session, rotateLyricsSnippets(storage, tracks, session.runId))
      rememberLyricsRun(storage, tracks)
      captureProductEvent({
        name: "run_started",
        properties: {
          ...getRunAnalyticsContext(session),
          totalTracks: tracks.length,
        },
      })
      router.push("/game")
    } catch (error) {
      console.warn("Lyrics Medium pool unavailable:", error)
      setModeSelectionError("Lyrics are unavailable right now. Try a different mode.")
    }
  }

  const startLyricsDiscovery = async () => {
    setModeSelectionError(null)
    setLoadingLyrics(true)
    try {
      const session = createGameSession({
        kind: "lyrics",
        playbackMode: "lyrics",
        id: LYRICS_DISCOVERY,
      })
      const tracks = await fetchLyricsMix(session.runId)
      startRun(storage, session, tracks)
      captureProductEvent({
        name: "run_started",
        properties: { ...getRunAnalyticsContext(session), totalTracks: tracks.length },
      })
      router.push("/game")
    } catch {
      setModeSelectionError(
        "Couldn’t find five lyric clues. Retry Discovery mix or play Lyrics quick mix."
      )
    } finally {
      setLoadingLyrics(false)
    }
  }
  const discovery = useDiscovery()
  const startGenrePractice = (genre: TrackGenre, kind: "genre" | "discovery" = "genre") => {
    setModeSelectionError(null)
    try {
      const session = createGameSession({
        kind,
        playbackMode: "audio",
        id: `${kind}-${genre}`,
        genre,
      })
      const tracks =
        kind === "discovery"
          ? nextMix(discovery.songs, genre, session.runId)
          : selectGenrePracticeTracks(genre, session.runId, undefined, {
              recentTrackKeys: readRecentGenreTrackKeys(storage, genre),
            })

      if (kind === "genre") rememberGenreRun(storage, genre, tracks)
      startRun(storage, session, tracks)
      captureProductEvent({
        name: "run_started",
        properties: {
          ...getRunAnalyticsContext(session),
          totalTracks: tracks.length,
        },
      })
      router.push("/game")
    } catch (error) {
      if (kind === "discovery") {
        setModeSelectionError("This mix is unavailable. Try a different genre or return later.")
        return
      }
      console.warn(`Genre Medium pool unavailable for ${genre}:`, error)
      setModeSelectionError(`${GENRE_LABELS[genre]} practice is unavailable. Try another genre.`)
    }
  }

  const picker = {
    genres: GENRES,
    labels: GENRE_LABELS,
    disabled: busy,
    progress: genreProgress,
  }
  const savedMode =
    resumable &&
    {
      daily: "Daily challenge",
      lyrics: resumable.session.id === LYRICS_DISCOVERY ? "Lyrics discovery" : "Lyrics quick mix",
      genre: "Genre practice",
      playlist: "Your playlist",
      discovery: "Discovery mix",
    }[resumable.session.kind]
  const stats = (
    <>
      <div className="stats-line">
        <span>
          Current streak<strong>{dailyProgress.currentStreak}</strong>
        </span>
        <span>
          Best streak<strong>{dailyProgress.bestStreak}</strong>
        </span>
        <span>
          Today’s best<strong>{todayDailyRecord?.bestScore ?? "—"}</strong>
        </span>
      </div>
      <div data-testid="daily-week" className="week">
        {recentDailyDays.map(({ dateKey, record }) => (
          <div key={dateKey}>
            {new Date(dateKey).toLocaleDateString("en-US", {
              weekday: "short",
              timeZone: "UTC",
            })}
            <span title={dateKey} className={record ? "played" : ""}>
              {record?.bestScore ?? "–"}
            </span>
          </div>
        ))}
      </div>
    </>
  )
  return (
    <main className="home-shell">
      <header className="brandbar">
        <h1>
          <Brand />
        </h1>
        <nav aria-label="Game guide">
          <Dialog>
            <DialogTrigger className="simple-link stats-trigger" aria-label="Daily stats">
              <BarChart3 size={20} />
              <span>My stats</span>
            </DialogTrigger>
            <DialogContent className="music-dialog">
              <DialogTitle>Daily stats</DialogTitle>
              <DialogDescription>
                Saved on this device. A new challenge starts at midnight UTC.
              </DialogDescription>
              {stats}
            </DialogContent>
          </Dialog>
          <HowToPlay />
          <ThemeToggle />
        </nav>
      </header>
      {resumable && (
        <section className="resume-bar" data-testid="continue-run-banner">
          <span>
            <strong>{savedMode}</strong>Track {resumable.state.currentIndex + 1} of{" "}
            {resumable.tracks.length}
          </span>
          <button className="secondary" disabled={busy} onClick={() => setConfirmIntent("discard")}>
            Discard
          </button>
          <button className="primary" disabled={busy} onClick={continueRun}>
            Continue run
          </button>
        </section>
      )}
      <div className="daily-layout">
        <section className="daily-art" data-testid="home-daily-card">
          <Vinyl />
          <div className="daily-copy">
            <p>
              <CalendarDays size={17} /> Today · {todayDateLabel}
            </p>
            <h2>Daily challenge</h2>
            <p>
              {todayDailyRecord
                ? "Your best score today is " + todayDailyRecord.bestScore + " out of 300."
                : "Guess 3 songs in 6 tries each."}
            </p>
            <button
              className="primary"
              onClick={() => requestNewRun(startDailyChallenge)}
              disabled={busy || !todayDateKey}
            >
              {isDailyLoading ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <Play size={17} fill="currentColor" />
              )}
              {isDailyLoading
                ? "Loading songs…"
                : dailyError
                  ? "Try again"
                  : todayDailyRecord
                    ? "Play again"
                    : "Start today's challenge"}
            </button>
          </div>
        </section>
        <aside className="play-surface desktop-stats">
          <h2>
            <BarChart3 size={21} /> Daily stats
          </h2>
          {stats}
          <p className="hint">New challenge at midnight UTC</p>
        </aside>
      </div>
      {dailyError && (
        <p role="alert" className="warning" data-testid="daily-error">
          {dailyError}
        </p>
      )}
      <h2 className="mode-title">More ways to play</h2>
      <section data-testid="home-mode-grid" className="mode-list">
        <button
          className="mode-row"
          aria-label="Start Lyrics Quick Mix"
          disabled={busy}
          onClick={() => requestNewRun(startLyricsMode)}
        >
          <span className="mode-icon lilac">
            <Mic2 />
          </span>
          <span>
            <strong>Lyrics quick mix</strong>
            <small>Guess 5 songs from lyrics alone</small>
          </span>
          <ChevronRight />
        </button>
        <GenrePicker
          {...picker}
          start={(genre) => requestNewRun(() => startGenrePractice(genre))}
        />
        <GenrePicker
          {...picker}
          discovery={discovery}
          startLyrics={() => requestNewRun(startLyricsDiscovery)}
          start={(genre) => requestNewRun(() => startGenrePractice(genre, "discovery"))}
        />
        <button className="mode-row" disabled={busy} onClick={handleGuestPlay}>
          <span className="mode-icon sky">
            <ListMusic />
          </span>
          <span>
            <strong>Your playlist</strong>
            <small>Play a public YouTube playlist</small>
          </span>
          <ChevronRight />
        </button>
      </section>
      {loadingLyrics && (
        <p role="status" className="hint flex items-center justify-center gap-2 mt-3">
          <Loader2 size={17} className="animate-spin" />
          Finding five new lyric clues…
        </p>
      )}
      {modeSelectionError && (
        <p className="warning" role="alert" data-testid="mode-selection-error">
          {modeSelectionError}
        </p>
      )}
      <AlertDialog
        open={confirmIntent !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmIntent(null)
            pendingStartRef.current = null
          }
        }}
      >
        <AlertDialogContent className="music-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmIntent === "start" ? "Replace your current game?" : "Discard this run?"}
            </AlertDialogTitle>
            <AlertDialogDescription className="hint">
              You’ll lose the guesses and points from this unfinished game.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="secondary">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDiscard} className="primary">
              {confirmIntent === "start" ? "Discard and start" : "Discard run"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
