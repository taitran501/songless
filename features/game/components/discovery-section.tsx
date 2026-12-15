import { ChevronRight, Compass, Headphones, Play } from "lucide-react"
import type { TrackGenre } from "@/lib/tracks"
import type { GenreProgressRecord } from "@/lib/genre-progress"
import type { useDiscovery } from "../application/use-discovery"
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog"
import { useState } from "react"

export function GenrePicker({
  discovery,
  startLyrics,
  progress,
  disabled,
  start,
  labels,
  genres,
}: {
  startLyrics?: () => void
  discovery?: ReturnType<typeof useDiscovery>
  progress: Record<TrackGenre, GenreProgressRecord>
  disabled: boolean
  start: (genre: TrackGenre) => void
  labels: Record<TrackGenre, string>
  genres: TrackGenre[]
}) {
  const [open, setOpen] = useState(false)
  const title = discovery ? "Discovery mix" : "Practice by genre"
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger disabled={disabled} className="mode-row">
        <span className={discovery ? "mode-icon mint" : "mode-icon apricot"}>
          {discovery ? <Compass /> : <Headphones />}
        </span>
        <span>
          <strong>{title}</strong>
          <small>
            {discovery
              ? "Discover songs by audio or lyrics"
              : "Play 5 songs and beat your best score"}
          </small>
        </span>
        <ChevronRight />
      </DialogTrigger>
      <DialogContent className="music-dialog">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {discovery
            ? "Guess 5 songs from lyrics, or pick a genre to play audio. Difficulty varies."
            : "Pick a genre for 5 songs at medium difficulty."}
        </DialogDescription>
        {startLyrics && (
          <button
            className="secondary"
            disabled={disabled}
            onClick={() => {
              setOpen(false)
              startLyrics()
            }}
          >
            Lyrics discovery · All genres
          </button>
        )}
        {discovery?.failed ? (
          <button className="secondary" onClick={discovery.retry}>
            Retry loading mixes
          </button>
        ) : (
          <div className="genre-list">
            {genres.map((genre) => {
              const count = discovery?.songs.filter((s) => s.genre === genre).length ?? 0
              const record = progress[genre]
              return (
                <button
                  key={genre}
                  className="mode-row"
                  aria-label={(discovery ? "Mix " : "") + labels[genre]}
                  disabled={disabled || (!!discovery && count < 5)}
                  onClick={() => {
                    setOpen(false)
                    start(genre)
                  }}
                >
                  <span>
                    <strong>{labels[genre]}</strong>
                    <small>
                      {discovery
                        ? discovery.songs.length
                          ? count + " songs"
                          : "Loading…"
                        : record.completedRuns
                          ? "Best score " + record.bestScore + " · Best streak " + record.bestStreak
                          : "Start practice"}
                    </small>
                  </span>
                  <Play size={18} />
                </button>
              )
            })}
          </div>
        )}
        {discovery && (
          <p className="hint">
            YouTube may show the title. If a video is unavailable, use a text clue or change the
            song.
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
