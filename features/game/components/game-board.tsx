import { maskTitle } from "../domain/title-clue"
import { selectLyricsSnippetIndex } from "@/lib/lyrics-clues"
import { AlertTriangle, Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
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
import { GameModal } from "@/components/game-modal"
import { GuessPanel } from "@/components/game/guess-panel"
import { LyricsCluePanel } from "@/components/game/lyrics-clue-panel"
import { PlaybackPanel } from "@/components/game/playback-panel"
import { ProgressPanel } from "@/components/game/progress-panel"
import { isGenreSession } from "@/lib/game-session"
import type { useGameController } from "../application/use-game-controller"
type Controller = ReturnType<typeof useGameController>
import { GameSummary } from "./game-summary"
export function GameBoard(controller: Controller) {
  const {
    router,
    isLoading,
    tracks,
    isRunComplete,
    correctCount,
    score,
    dailyDate,
    session,
    isLyricsMode,
    navigation,
    currentIndex,
    currentStreak,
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
    showExitConfirm,
    setShowExitConfirm,
    exitRun,
  } = controller
  if (isLoading) {
    return (
      <div
        key="game-loading"
        className="min-h-screen bg-[#030712] text-gray-100 flex items-center justify-center relative overflow-hidden font-sans"
      >
        <Loader2 className="w-10 h-10 text-green-400 animate-spin mx-auto mb-4" />
      </div>
    )
  }

  if (tracks.length === 0) {
    return (
      <div
        key="game-empty"
        className="min-h-screen bg-[#030712] text-gray-100 flex items-center justify-center p-4"
      >
        <div className="text-center max-w-md bg-gray-900/40 p-8 rounded-2xl">
          <AlertTriangle className="w-12 h-12 text-yellow-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold mb-2">No Tracks Loaded</h2>
          <Button onClick={() => router.push("/playlist")} className="w-full h-12">
            Back to Playlist
          </Button>
        </div>
      </div>
    )
  }

  if (isRunComplete) {
    return <GameSummary {...controller} />
  }

  if (currentIndex >= tracks.length) {
    return null
  }

  const useTitleClue = session?.kind === "discovery" && Boolean(playback.playbackError)
  const panelMode = useTitleClue ? "lyrics" : gameMode

  return (
    <div
      key="game-active"
      className="min-h-screen bg-[#020617] text-[#dce5d9] flex flex-col relative overflow-hidden font-sans p-4 sm:p-6 md:p-8"
      style={{
        backgroundImage: "radial-gradient(circle, rgba(255,255,255,0.018) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
      }}
    >
      <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-indigo-500/10 blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] rounded-full bg-[#10b981]/5 blur-[150px] pointer-events-none" />

      <div className="max-w-2xl mx-auto w-full relative z-10 flex-1 flex flex-col justify-center py-4">
        <GameHeader {...controller} />

        {!isLyricsMode && currentTrack.source !== "clip" && (
          <div
            hidden
            ref={youtubeContainerRef}
            data-testid="youtube-player-host"
            className="mx-auto my-3 w-full max-w-md aspect-video min-h-[200px] empty:hidden"
          />
        )}

        <ProgressPanel
          currentIndex={currentIndex}
          totalTracks={tracks.length}
          currentStage={currentStage}
          stageDurations={stageDurations}
          progress={isLyricsMode ? 100 : playback.progress}
          isPlaying={isLyricsMode ? false : playback.isPlaying}
          score={score}
          correctCount={correctCount}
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
          <section className="mb-6 rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-4 text-center">
            <p role="status" className="text-sm text-slate-300">
              Audio unavailable. Guess from the artist and title clue, or change songs.
            </p>
            <p className="mt-3 font-semibold text-emerald-300">{currentTrack.artists}</p>
            <p className="my-3 break-words font-mono text-xl tracking-widest" aria-live="polite">
              {maskTitle(currentTrack.name, currentStage, stageDurations.length)}
            </p>
            <Button variant="outline" onClick={onRetry} disabled={isRoundLocked}>
              CHANGE SONG
            </Button>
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
            onPlay={handlePlay}
            onPause={() => void playback.pause()}
            onResume={() => void playback.resume()}
            onRetry={onRetry}
          />
        )}

        <GuessPanel
          guess={guess}
          guesses={guesses}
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
            backLabel={navigation.exitLabel}
            guesses={modalContent.guesses}
            trackIndex={modalContent.trackIndex}
            pointsEarned={modalContent.pointsEarned}
            nextLabel={modalContent.trackIndex === tracks.length - 1 ? "VIEW SUMMARY" : "NEXT SONG"}
            mode={gameMode}
            dailyDate={dailyDate}
            score={score}
            session={session}
            onReportAudio={onReportAudio}
          />
        )}

        <AlertDialog open={showExitConfirm} onOpenChange={setShowExitConfirm}>
          <AlertDialogContent className="border-white/10 bg-[#090d16] text-white">
            <AlertDialogHeader>
              <AlertDialogTitle>Exit and discard this run?</AlertDialogTitle>
              <AlertDialogDescription className="text-[#9ca3af]">
                Your current guesses, score, and track progress will be cleared.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="border-white/10 bg-transparent text-white hover:bg-white/5 hover:text-white">
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={exitRun}
                className="bg-[#ef4444] text-white hover:bg-[#dc2626]"
              >
                Exit and discard
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  )
}

function GameHeader({
  dailyDate,
  session,
  isLyricsMode,
  currentStreak,
  requestExitRun,
  navigation,
}: Controller) {
  const activeModeLabel = dailyDate
    ? "Daily Challenge"
    : isGenreSession(session)
      ? `${session.genre.toUpperCase()} Practice`
      : isLyricsMode
        ? "Partial Lyrics Mode"
        : session?.kind === "discovery"
          ? "Discovery Mix"
          : "Audio Playlist Mode"
  const activeModeDetail = dailyDate
    ? dailyDate
    : isGenreSession(session)
      ? `${currentStreak} current streak`
      : isLyricsMode
        ? "Lyrics clues"
        : session?.kind === "discovery"
          ? session.genre?.toUpperCase() + " · Unranked"
          : "Audio clips"

  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-extrabold tracking-tight bg-gradient-to-r from-[#10b981] via-emerald-400 to-[#10b981] bg-clip-text text-transparent">
            Songless<span className="text-white font-light">Unlimited</span>
          </h1>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-[#10b981]/30 bg-[#10b981]/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#10b981]">
            Mode: {activeModeLabel}
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9ca3af]">
            {activeModeDetail}
          </span>
        </div>
      </div>
      <Button
        onClick={requestExitRun}
        variant="outline"
        size="sm"
        className="bg-transparent border-white/10 text-[#9ca3af] hover:bg-white/5 hover:text-white sm:mt-1"
      >
        <X className="w-4 h-4 mr-1.5" /> {navigation.exitLabel}
      </Button>
    </div>
  )
}
