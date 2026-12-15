"use client"

import Image from "next/image"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"
import { Share2, SkipForward, Music } from "lucide-react"
import {
  captureProductEvent,
  getRunAnalyticsContext,
} from "@/lib/analytics"
import type { GameSessionMeta } from "@/lib/game-session"
import {
  buildEmojiGrid,
  buildShareText,
  copyShareText,
  resolveShareUrl,
} from "@/lib/sharing"
import type { GameMode, GameTrack } from "@/lib/tracks"

interface GameModalProps {
  isOpen: boolean
  correct: boolean
  track: GameTrack | null
  onNext: () => void | Promise<void>
  isNextPending?: boolean
  onBack?: () => void
  backLabel?: string
  guesses: string[]
  trackIndex: number
  pointsEarned?: number
  nextLabel?: string
  mode?: GameMode
  dailyDate?: string | null
  score?: number
  session?: GameSessionMeta | null
  onReportAudio?: () => void
}

export function GameModal({
  isOpen,
  correct,
  track,
  onNext,
  isNextPending = false,
  onBack,
  backLabel = "Back to Playlist Setup",
  guesses = [],
  trackIndex,
  pointsEarned = 0,
  nextLabel = "NEXT SONG",
  mode = "audio",
  dailyDate = null,
  score = 0,
  session = null,
  onReportAudio,
}: GameModalProps) {
  const { toast } = useToast()

  const emojiGrid = buildEmojiGrid(correct, guesses)

  const handleShare = async () => {
    try {
      const appUrl = resolveShareUrl(process.env.NEXT_PUBLIC_APP_URL, window.location.origin)
      const shareText = buildShareText({
        correct,
        guesses,
        trackIndex,
        mode,
        kind: session?.kind,
        dailyDate,
        score,
        appUrl,
      })
      await copyShareText(navigator.clipboard, shareText)
      if (session) {
        captureProductEvent({
          name: "result_shared",
          properties: {
            ...getRunAnalyticsContext(session),
            scope: "track",
            success: true,
          },
        })
      }
      
      toast({
        title: "Copied to clipboard!",
        description: "You can now share your results with friends.",
      })
    } catch (error) {
      if (session) {
        captureProductEvent({
          name: "result_shared",
          properties: {
            ...getRunAnalyticsContext(session),
            scope: "track",
            success: false,
          },
        })
      }
      console.error("Failed to copy share text:", error)
      toast({
        title: "Copy failed",
        description: "Please copy the result manually.",
        variant: "destructive"
      })
    }
  }

  const stageDurations = [0.5, 1, 2, 4, 8, 15]
  const clipListened = correct ? `${stageDurations[guesses.length - 1]}s` : "15s"
  const isLyricsMode = mode === "lyrics"
  const isDiscovery = session?.kind === "discovery"

  return (
    <Dialog open={isOpen} onOpenChange={() => undefined}>
      <DialogContent showCloseButton={false} data-testid="game-result-modal" className={`w-[calc(100vw-2rem)] max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto backdrop-blur-3xl rounded-2xl p-4 sm:p-6 border-[1.5px] text-white flex flex-col items-center outline-none ${
        correct
          ? "bg-[#090d16]/90 border-[#10b981] shadow-[0_0_25px_rgba(16,185,129,0.3),inset_0_0_15px_rgba(16,185,129,0.1)]"
          : "bg-[#090d16]/90 border-[#ef4444] shadow-[0_0_25px_rgba(239,68,68,0.3),inset_0_0_15px_rgba(239,68,68,0.1)]"
      }`}>
        {/* Header */}
        <div className="text-center mb-4 pr-8">
          <DialogTitle className={`font-sans text-2xl sm:text-3xl font-extrabold tracking-tight ${
            correct ? "text-[#10b981] drop-shadow-[0_0_20px_rgba(16,185,129,0.7)]" : "text-[#ef4444] drop-shadow-[0_0_20px_rgba(239,68,68,0.7)]"
          }`}>
            {correct ? "SOLVED! 🎉" : "TRACK FAILED"}
          </DialogTitle>
          <DialogDescription
            className={`mt-2 text-xs ${correct ? "text-[#a7f3d0]" : "text-[#fca5a5]"}`}
          >
            {correct
              ? `Solved in ${guesses.length} attempt${guesses.length === 1 ? "" : "s"}. Your run continues with the next song.`
              : "This track is over. Skips and reveals count as attempts; your run continues with the next song."}
          </DialogDescription>
        </div>

        {/* Album Cover */}
        <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-lg overflow-hidden shadow-[0_16px_36px_rgba(0,0,0,0.55)] mb-4 ring-1 ring-white/20 flex items-center justify-center bg-gray-900">
          {track?.albumImage ? (
            <Image width={176} height={176} unoptimized alt="Album Art" className="w-full h-full object-cover animate-fade-in" src={track.albumImage} />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-indigo-500/20 to-purple-500/20 flex items-center justify-center">
              <Music className="w-16 h-16 text-indigo-400" />
            </div>
          )}
        </div>

        {/* Song Metadata */}
        <div className="text-center mb-5 w-full px-4 select-text">
          {track?.source==="clip" && <a className="text-xs underline" target="_blank" rel="noreferrer" href={"/credits#"+track.challengeId}>Audio credits</a>}
          <h2 className="font-sans text-lg sm:text-xl text-white mb-1 font-bold truncate">{track?.name || "Unknown Track"}</h2>
          <p className="font-sans text-sm text-[#9ca3af] truncate">{track?.artists || "Unknown Artist"}</p>
        </div>

        {/* Stat Summary Grid */}
        <div className="w-full grid grid-cols-2 gap-3 mb-5 select-text">
          <div className="bg-white/[0.03] rounded-lg border border-white/10 p-3 text-center">
            <p className="text-[10px] text-gray-400 mb-1 uppercase tracking-[0.1em] font-semibold">Attempts Used</p>
            <p className={`text-xl font-bold ${correct ? "text-[#10b981]" : "text-[#ef4444]"}`}>
              {correct ? `${guesses.length} / 6` : "6 / 6"}
            </p>
          </div>
          <div className="bg-white/[0.03] rounded-lg border border-white/10 p-3 text-center">
            <p className="text-[10px] text-gray-400 mb-1 uppercase tracking-[0.1em] font-semibold">
              {isDiscovery ? "Stage reached" : isLyricsMode ? "Clue Level" : "Clip Listened"}
            </p>
            <p className="text-xl text-white font-bold">{isDiscovery || isLyricsMode ? `${guesses.length} / 6` : clipListened}</p>
          </div>
          <div className="col-span-2 bg-[#10b981]/10 rounded-lg border border-[#10b981]/25 p-3 text-center">
            <p className="text-[10px] text-[#10b981] mb-1 uppercase tracking-[0.1em] font-semibold">Points Earned</p>
            <p className="text-2xl text-white font-bold">{correct ? `+${pointsEarned}` : "+0"}</p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="w-full flex flex-col gap-3">
          {/* Primary Action */}
          <Button
            onClick={onNext}
            disabled={isNextPending}
            aria-busy={isNextPending}
            className={`w-full bg-[#10b981] hover:bg-[#10b981]/80 hover:shadow-[0_0_25px_rgba(16,185,129,0.5)] hover:scale-[1.02] active:scale-[0.98] text-black font-bold py-5 rounded-lg shadow-lg transition-all duration-300 flex items-center justify-center gap-2`}
          >
            {nextLabel}
            <SkipForward className="w-5 h-5 fill-black text-black" />
          </Button>

          {/* Secondary Action */}
          <Button
            onClick={handleShare}
            disabled={isNextPending}
            className="w-full bg-white/[0.03] border border-white/20 text-white backdrop-blur-md font-semibold py-5 rounded-lg hover:bg-white/10 transition-all duration-300 active:scale-[0.98] flex items-center justify-center gap-2"
          >
            <Share2 className="w-4 h-4" />
            SHARE RESULTS
            <span className="ml-2 font-mono text-sm tracking-tighter text-gray-400">{emojiGrid}</span>
          </Button>

          {!isLyricsMode && onReportAudio && (
            <button
              type="button"
              onClick={onReportAudio}
              disabled={isNextPending}
              className="w-full py-1 text-[11px] text-[#6b7280] transition-colors hover:text-white disabled:opacity-50"
              data-testid="audio-quality-report"
            >
              AUDIO PLAYBACK ISSUE?
            </button>
          )}

          {/* Tertiary Action */}
          {onBack && (
            <button
              onClick={onBack}
              disabled={isNextPending}
              className="w-full cursor-pointer text-[#9ca3af] hover:text-white text-xs py-2 transition-colors duration-300 active:scale-95 underline-offset-4 hover:underline text-center disabled:cursor-not-allowed disabled:opacity-50"
            >
              {backLabel}
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
