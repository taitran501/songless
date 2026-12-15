"use client"

import Image from "next/image"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { useToast } from "@/hooks/use-toast"
import { Share2, ArrowRight, Disc3, Check, Music } from "lucide-react"
import { captureProductEvent, getRunAnalyticsContext } from "@/lib/analytics"
import type { GameSessionMeta } from "@/lib/game-session"
import { buildShareText, copyShareText, resolveShareUrl } from "@/lib/sharing"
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
        variant: "destructive",
      })
    }
  }

  const last = nextLabel === "VIEW SUMMARY"
  return (
    <Dialog open={isOpen} onOpenChange={() => undefined}>
      <DialogContent
        showCloseButton={false}
        data-testid="game-result-modal"
        className="music-dialog result-dialog"
      >
        <span className={correct ? "mode-icon mint" : "mode-icon apricot"}>
          {correct ? <Check /> : <Music />}
        </span>
        <DialogTitle>{correct ? "Solved!" : "Here’s the answer"}</DialogTitle>
        <DialogDescription>
          {correct
            ? "+" +
              pointsEarned +
              " points in " +
              guesses.length +
              (guesses.length === 1 ? " try" : " tries")
            : last
              ? "No points this time. View your score next."
              : "No points this time. Try the next song."}
        </DialogDescription>
        <div className="reveal">
          {track?.albumImage ? (
            <Image
              alt=""
              src={track.albumImage}
              unoptimized
              width={64}
              height={64}
              className="size-16 object-cover"
            />
          ) : (
            <Disc3 size={48} />
          )}
          <span>
            <strong>{track?.name}</strong>
            {track?.artists}
          </span>
        </div>
        <button
          className="primary"
          onClick={onNext}
          disabled={isNextPending}
          aria-busy={isNextPending}
        >
          {last ? "View summary" : "Next song"}
          <ArrowRight size={18} />
        </button>
        <div className="helper-row">
          {onBack && (
            <button onClick={onBack} className="simple-link" disabled={isNextPending}>
              {backLabel}
            </button>
          )}
          <button onClick={handleShare} disabled={isNextPending} className="simple-link">
            <Share2 size={16} />
            Share result
          </button>
        </div>
        {mode === "audio" && onReportAudio && (
          <button
            className="report"
            onClick={onReportAudio}
            disabled={isNextPending}
            data-testid="audio-quality-report"
          >
            Report an audio problem
          </button>
        )}
      </DialogContent>
    </Dialog>
  )
}
