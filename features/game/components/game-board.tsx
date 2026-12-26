import { ThemeToggle } from "@/components/theme-toggle"
import { maskTitle } from "../domain/title-clue"
import { selectLyricsSnippetIndex } from "@/lib/lyrics-clues"
import { ArrowLeft, Loader2 } from "lucide-react"
import { HowToPlay } from "@/components/songless"
import { GameModal } from "@/components/game-modal"
import { GuessPanel } from "@/components/game/guess-panel"
import { LyricsCluePanel } from "@/components/game/lyrics-clue-panel"
import { PlaybackPanel } from "@/components/game/playback-panel"
import { ProgressPanel } from "@/components/game/progress-panel"
import { isGenreSession } from "@/lib/game-session"
import type { useGameController } from "../application/use-game-controller"
type Controller = ReturnType<typeof useGameController>
import { RunPanel } from "./run-panel"
import { GameSummary } from "./game-summary"
export function GameBoard(controller: Controller) {
  const {
    router,
    isLoading,
    tracks,
    isRunComplete,
    stageScores,
    score,
    dailyDate,
    session,
    isLyricsMode,

    currentIndex,

    youtubeContainerRef,
    requestExitRun,
    currentTrack,
    currentStage,
    guesses,
    stageDurations,
    playback,
    handlePlay,
    onRetry,
    guess,
    suggestions,
    isSearching,
    showSuggestions,
    isRoundLocked,
    searchContainerRef,
    setGuess,
    setSelectedUri,
    setSelectedSuggestion,
    setShowSuggestions,
    cancelSearchSuggestions,
    submitAttempt,
    gameMode,
    showModal,
    modalContent,
    isTrackTransitioning,
    handleNextSong,
    isNextPending,
    onReportAudio,
  } = controller
  if (isLoading)
    return (
      <main className="play-shell">
        <Loader2 className="animate-spin mx-auto" aria-label="Loading game" />
      </main>
    )
  if (!tracks.length)
    return (
      <main className="play-shell">
        <button className="primary" onClick={() => router.push("/")}>
          Choose a game
        </button>
      </main>
    )
  if (isRunComplete) {
    return <GameSummary {...controller} />
  }

  if (currentIndex >= tracks.length) {
    return null
  }

  const useTitleClue = session?.kind === "discovery" && Boolean(playback.playbackError)
  const panelMode = useTitleClue ? "lyrics" : gameMode

  const label = dailyDate
    ? "Daily challenge"
    : isGenreSession(session)
      ? session.genre.toUpperCase() + " practice"
      : isLyricsMode
        ? controller.isLyricsDiscovery
          ? "Lyrics discovery"
          : "Lyrics quick mix"
        : session?.kind === "discovery"
          ? "Discovery mix"
          : "YouTube playlist"
  return (
    <main className="play-shell wide-shell">
      <header className="brandbar">
        <button type="button" onClick={requestExitRun} className="simple-link">
          <ArrowLeft size={18} />
          Home
        </button>
        <h1>{label}</h1>
        <nav>
          <HowToPlay />
          <ThemeToggle />
        </nav>
      </header>
      <div className="game-layout">
        <div className="play-surface">
          <ProgressPanel
            currentIndex={currentIndex}
            totalTracks={tracks.length}
            currentStage={currentStage}
            stageDurations={stageDurations}
            points={stageScores[currentStage]}
            score={score}
            mode={panelMode}
          />

          {isLyricsMode && currentTrack ? (
            <LyricsCluePanel
              track={currentTrack}
              currentStage={currentStage}
              snippetIndex={selectLyricsSnippetIndex(
                currentTrack,
                session?.runId ?? session?.id ?? "lyrics"
              )}
            />
          ) : useTitleClue ? (
            <section className="clue-sheet">
              <small role="status">
                Audio unavailable. Guess from the artist and title clue, or change songs.
              </small>
              <strong>
                Artist · <span>{currentTrack.artists}</span>
              </strong>
              <p aria-live="polite">
                Title · {maskTitle(currentTrack.name, currentStage, stageDurations.length)}
              </p>
              <button className="secondary" onClick={onRetry} disabled={isRoundLocked}>
                Change song
              </button>
            </section>
          ) : (
            <PlaybackPanel
              progress={playback.progress}
              isPlayerReady={playback.isPlayerReady}
              isResolvingAudio={playback.isResolvingAudio}
              loadingStep={playback.loadingStep}
              playbackError={playback.playbackError}
              canRetryAudio={playback.canRetryAudio}
              isRetryingAudio={playback.isRetryingAudio}
              isPlaying={playback.isPlaying}
              isPaused={playback.isPaused}
              isBuffering={playback.isBuffering}
              onPlay={handlePlay}
              onPause={() => void playback.pause()}
              onResume={() => void playback.resume()}
              onRetry={onRetry}
            />
          )}

          <GuessPanel
            audioUnavailable={controller.audioUnavailable}
            guess={guess}
            guesses={showModal ? [] : guesses}
            currentStage={currentStage}
            stageDurations={stageDurations}
            suggestions={suggestions}
            isSearching={isSearching}
            showSuggestions={showSuggestions}
            isDisabled={isRoundLocked}
            searchContainerRef={searchContainerRef}
            onGuessChange={(value) => {
              setGuess(value)
              setSelectedUri(null)
              setSelectedSuggestion(null)
            }}
            onFocus={() => setShowSuggestions(true)}
            onSelectSuggestion={(suggestion) => {
              cancelSearchSuggestions()
              setGuess(`${suggestion.artists} - ${suggestion.name}`)
              setSelectedUri(suggestion.uri)
              setSelectedSuggestion(suggestion)
              setShowSuggestions(false)
            }}
            onSubmitGuess={() => {
              setShowSuggestions(false)
              cancelSearchSuggestions()
              void submitAttempt(false)
            }}
            onDismissSuggestions={() => {
              setShowSuggestions(false)
              cancelSearchSuggestions()
            }}
            onSkip={() => void submitAttempt(true)}
            mode={panelMode}
          />

          {showModal && modalContent && !isTrackTransitioning && (
            <GameModal
              isOpen
              correct={modalContent.correct}
              track={modalContent.track}
              onNext={handleNextSong}
              isNextPending={isNextPending}
              onBack={() => {
                requestExitRun()
              }}
              backLabel="Save and exit"
              guesses={modalContent.guesses}
              trackIndex={modalContent.trackIndex}
              pointsEarned={modalContent.pointsEarned}
              nextLabel={
                modalContent.trackIndex === tracks.length - 1 ? "VIEW SUMMARY" : "NEXT SONG"
              }
              mode={gameMode}
              dailyDate={dailyDate}
              score={score}
              session={session}
              onReportAudio={onReportAudio}
            />
          )}
        </div>
        <div className="round-side">
          {!isLyricsMode && currentTrack.source !== "clip" && (
            <div
              ref={youtubeContainerRef}
              data-testid="youtube-player-host"
              aria-hidden="true"
              tabIndex={-1}
              style={{
                position: "fixed",
                left: "-10000px",
                top: "-10000px",
                width: "1px",
                height: "1px",
                overflow: "hidden",
                clipPath: "inset(50%)",
                opacity: 0,
                pointerEvents: "none",
                zIndex: 0,
                contain: "strict",
              }}
            />
          )}

          <RunPanel
            tracks={tracks}
            currentIndex={currentIndex}
            results={controller.trackResults}
            solved={controller.correctCount}
            audio={panelMode === "audio" && !controller.audioUnavailable}
            locked={isRoundLocked}
            searchRef={searchContainerRef}
          />
        </div>
      </div>
    </main>
  )
}
