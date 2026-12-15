import { ArrowLeft, RotateCcw, Share2, Trophy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { isGenreSession } from "@/lib/game-session"
import type { useGameController } from "../application/use-game-controller"
type Controller = ReturnType<typeof useGameController>
function summarizeAttempts(results: readonly { attempts: readonly unknown[] }[]) {
  const counts = new Map<number, number>()
  for (const result of results) {
    const attempts = result.attempts.length
    if (attempts < 1) continue
    counts.set(attempts, (counts.get(attempts) ?? 0) + 1)
  }
  return Array.from({ length: 6 }, (_, index) => {
    const attempts = index + 1
    return { attempts, count: counts.get(attempts) ?? 0 }
  }).filter((item) => item.count > 0)
}

export function GameSummary({
  tracks,
  stageDurations,
  correctCount,
  solvedStageTotal,
  stageScores,
  score,
  trackResults,
  dailyDate,
  session,
  isLyricsMode,
  handleSummaryExit,
  navigation,
  bestRunStreak,
  genreProgress,
  dailyProgress,
  handleShareRun,
  handleReplayPlaylist,
  handleLoadAnotherPlaylist,
  currentStreak,
}: Controller) {
  const averageStage = correctCount > 0 ? (solvedStageTotal / correctCount).toFixed(1) : "-"
  const maxScore = tracks.length * stageScores[0]
  const accuracy = tracks.length > 0 ? Math.round((correctCount / tracks.length) * 100) : 0
  const attemptDistribution = summarizeAttempts(trackResults)
  const completeLabel = dailyDate
    ? "Daily Complete"
    : isGenreSession(session)
      ? "Genre Practice Complete"
      : isLyricsMode
        ? "Lyrics Complete"
        : session?.kind === "discovery" ? "Discovery Mix Complete" : "Playlist Complete"
  const completeModeLabel = dailyDate
    ? "Daily Challenge"
    : isGenreSession(session)
      ? `${session.genre.toUpperCase()} Practice`
      : isLyricsMode
        ? "Partial Lyrics Mode"
        : session?.kind === "discovery" ? "Discovery Mix" : "Audio Playlist Mode"

  return (
    <div
      key="game-complete"
      className="min-h-screen bg-[#020617] text-[#dce5d9] flex items-center justify-center p-4 sm:p-6 font-sans"
      style={{
        backgroundImage: "radial-gradient(circle, rgba(255,255,255,0.018) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
      }}
    >
      <div className="w-full max-w-xl bg-[#090d16]/70 border border-white/10 rounded-2xl p-6 sm:p-8 shadow-2xl ring-1 ring-white/5">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Button
            onClick={handleSummaryExit}
            variant="outline"
            size="sm"
            className="bg-transparent border-white/10 text-[#dce5d9] hover:bg-white/5 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            {navigation.secondaryLabel}
          </Button>
          <div className="rounded-full border border-[#10b981]/30 bg-[#10b981]/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#10b981]">
            Mode: {completeModeLabel}
          </div>
        </div>

        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#10b981]/10 border border-[#10b981]/30 flex items-center justify-center mb-4">
            <Trophy className="w-9 h-9 text-[#10b981]" />
          </div>
          <p className="font-display text-xs font-semibold text-[#10b981] uppercase tracking-widest mb-2">
            {completeLabel}
          </p>
          <h2 className="text-3xl font-extrabold text-white font-display">Final Score</h2>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-6">
          {/* Score with performance label */}
          <div className="col-span-2 bg-[#10b981]/10 border border-[#10b981]/25 rounded-xl p-5 text-center">
            <p className="text-[10px] text-[#10b981] uppercase tracking-wide font-semibold">
              Score
            </p>
            <p className="text-4xl font-extrabold text-white">{score}</p>
            <p className="text-xs text-[#9ca3af] mt-1">
              {accuracy === 100
                ? "🏆 Perfect — solved every track!"
                : accuracy >= 80
                  ? "🔥 Great job!"
                  : accuracy >= 50
                    ? "👍 Nice try!"
                    : "💪 Keep practicing!"}
            </p>
          </div>

          {/* Solved */}
          <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4 text-center">
            <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold">
              Solved
            </p>
            <p className="text-2xl font-extrabold text-white">
              {correctCount} / {tracks.length}
            </p>
          </div>

          {/* Accuracy */}
          <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4 text-center">
            <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold">
              Accuracy
            </p>
            <p className="text-2xl font-extrabold text-white">{accuracy}%</p>
          </div>

          {isGenreSession(session) && (
            <>
              <div className="bg-cyan-400/[0.06] border border-cyan-300/15 rounded-xl p-4 text-center">
                <p className="text-[10px] text-cyan-300 uppercase tracking-wide font-semibold">
                  Run Streak
                </p>
                <p className="text-2xl font-extrabold text-white">{bestRunStreak}</p>
              </div>
              <div className="bg-cyan-400/[0.06] border border-cyan-300/15 rounded-xl p-4 text-center">
                <p className="text-[10px] text-cyan-300 uppercase tracking-wide font-semibold">
                  Best Score
                </p>
                <p className="text-2xl font-extrabold text-white">{genreProgress.bestScore}</p>
              </div>
            </>
          )}

          {session?.kind === "daily" && (
            <>
              <div className="bg-amber-300/[0.06] border border-amber-200/15 rounded-xl p-4 text-center">
                <p className="text-[10px] text-amber-200 uppercase tracking-wide font-semibold">
                  Daily Streak
                </p>
                <p className="text-2xl font-extrabold text-white">{dailyProgress.currentStreak}</p>
              </div>
              <div className="bg-amber-300/[0.06] border border-amber-200/15 rounded-xl p-4 text-center">
                <p className="text-[10px] text-amber-200 uppercase tracking-wide font-semibold">
                  Best Streak
                </p>
                <p className="text-2xl font-extrabold text-white">{dailyProgress.bestStreak}</p>
              </div>
            </>
          )}

          {/* Average clip heard — how quickly they got it on average */}
          {correctCount > 0 &&
            (() => {
              const STAGE_DURATIONS_S = stageDurations.map((ms) => ms / 1000)
              const avgStageIdx = correctCount > 0 ? solvedStageTotal / correctCount - 1 : 0
              const clampedIdx = Math.max(0, Math.min(5, Math.round(avgStageIdx)))
              const avgClip = STAGE_DURATIONS_S[clampedIdx]
              return (
                <div className="col-span-2 bg-white/[0.03] border border-white/10 rounded-xl p-4 text-center">
                  <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold">
                    {isLyricsMode ? "Avg. Clue Level to Solve" : "Avg. Clip Heard to Solve"}
                  </p>
                  <p className="text-2xl font-extrabold text-white">
                    {isLyricsMode ? averageStage : `${avgClip}s`}
                  </p>
                  <p className="text-[10px] text-gray-500 mt-0.5">
                    {isLyricsMode
                      ? "Lower is better."
                      : avgClip <= 0.5
                        ? "Instant recognition — legendary!"
                        : avgClip <= 1
                          ? "Very fast!"
                          : avgClip <= 2
                            ? "Solid!"
                            : avgClip <= 4
                              ? "Getting there"
                              : "Needed some hints"}
                  </p>
                </div>
              )
            })()}

          {attemptDistribution.length > 0 && (
            <div
              data-testid="summary-attempt-distribution"
              className="col-span-2 bg-white/[0.03] border border-white/10 rounded-xl p-4 text-center"
            >
              <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold">
                Attempts distribution
              </p>
              <p className="mt-1 text-sm font-semibold text-white">
                {attemptDistribution
                  .map(
                    ({ attempts, count }) =>
                      `${attempts} attempt${attempts === 1 ? "" : "s"}: ${count}`
                  )
                  .join(" · ")}
              </p>
              <p className="mt-1 text-[10px] text-gray-500">
                Skips and reveals count as one attempt. Audio runs unlock up to 15 seconds.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <Button
            onClick={() => void handleShareRun()}
            className="h-12 w-full rounded-xl bg-[#10b981] font-bold text-black hover:bg-[#34d399]"
          >
            <Share2 className="mr-2 h-4 w-4" />
            SHARE RUN
          </Button>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              onClick={handleReplayPlaylist}
              className="flex-1 bg-[#10b981] hover:bg-[#10b981]/90 text-black font-bold h-12 rounded-xl"
            >
              <RotateCcw className="w-4 h-4 mr-2" />
              {navigation.replayLabel}
            </Button>
            <Button
              onClick={handleLoadAnotherPlaylist}
              variant="outline"
              className="flex-1 bg-transparent border-white/10 hover:bg-white/5 text-[#dce5d9] h-12 rounded-xl"
            >
              {navigation.secondaryLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
