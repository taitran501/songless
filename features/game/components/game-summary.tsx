import { ThemeToggle } from "@/components/theme-toggle"
import { ArrowLeft, RotateCcw, Share2, Trophy } from "lucide-react"
import { isGenreSession } from "@/lib/game-session"
import type { useGameController } from "../application/use-game-controller"
type Controller = ReturnType<typeof useGameController>
export function GameSummary({
  tracks,
  correctCount,
  solvedStageTotal,
  stageScores,
  score,
  trackResults,
  dailyDate,
  session,
  isLyricsMode,
  isLyricsDiscovery,
  loadingMix,
  handleSummaryExit,
  navigation,
  bestRunStreak,
  genreProgress,
  dailyProgress,
  handleShareRun,
  handleReplayPlaylist,
}: Controller) {
  const title = dailyDate
    ? "Daily complete"
    : isGenreSession(session)
      ? "Genre practice complete"
      : isLyricsMode
        ? isLyricsDiscovery
          ? "Lyrics discovery complete"
          : "Lyrics complete"
        : session?.kind === "discovery"
          ? "Discovery mix complete"
          : "Playlist complete"
  return (
    <main className="play-shell wide-shell">
      <header className="brandbar">
        <button disabled={loadingMix} onClick={handleSummaryExit} className="simple-link">
          <ArrowLeft size={18} />
          {session?.kind === "playlist" ? "Playlist" : "Home"}
        </button>
        <h1>{title}</h1>
        <nav>
          <ThemeToggle />
        </nav>
      </header>
      <div className="results-layout">
        <section className="play-surface summary">
          <Trophy className="mx-auto" color="var(--violet)" size={32} />
          <h2>Final score</h2>
          <strong className="points">
            {score}
            <small> / {tracks.length * stageScores[0]}</small>
          </strong>
          <p>
            Songs solved {correctCount} / {tracks.length}
          </p>
          {isGenreSession(session) && (
            <p className="hint">Personal best {genreProgress.bestScore} pts</p>
          )}
          {dailyDate && (
            <p className="hint">
              Daily streak {dailyProgress.currentStreak} · Best daily streak{" "}
              {dailyProgress.bestStreak}
            </p>
          )}
          <div className="stats-line breakdown">
            <span>
              Accuracy<strong>{Math.round((correctCount / tracks.length) * 100)}%</strong>
            </span>
            <span>
              Best streak<strong>{bestRunStreak}</strong>
            </span>
            <span>
              Tries per solve
              <strong>{correctCount ? (solvedStageTotal / correctCount).toFixed(1) : "—"}</strong>
            </span>
          </div>
          <div className="actions">
            <button className="secondary" onClick={handleShareRun}>
              <Share2 size={17} />
              Share run
            </button>
            <button className="primary" disabled={loadingMix} onClick={handleReplayPlaylist}>
              <RotateCcw size={17} />
              {loadingMix
                ? "Finding clues…"
                : navigation.replayLabel.charAt(0) + navigation.replayLabel.slice(1).toLowerCase()}
            </button>
          </div>
        </section>
        <section className="play-surface song-results">
          <h2>Song results</h2>
          <ol aria-label="Song results">
            {tracks.map((t, i) => {
              const result = trackResults[i]
              return (
                <li key={t.uri} className="track-row">
                  <span className="order">{i + 1}</span>
                  <span>
                    <strong>{t.name}</strong>
                    <small>{t.artists}</small>
                  </span>
                  <span className={result?.status === "solved" ? "positive" : "hint"}>
                    {result?.status === "solved"
                      ? "+" + result.points + " pts"
                      : result?.status === "failed"
                        ? "Missed"
                        : "—"}
                    {result?.attempts.length > 0 && (
                      <small>
                        {result.attempts.length} {result.attempts.length === 1 ? "try" : "tries"}
                      </small>
                    )}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      </div>
    </main>
  )
}
