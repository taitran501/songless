import { useEffect, type RefObject } from "react"
import { Check, Disc3, LockKeyhole, X } from "lucide-react"
import type { useGameController } from "../application/use-game-controller"

type Controller = ReturnType<typeof useGameController>

interface Props {
  tracks: Controller["tracks"]
  currentIndex: number
  results: Controller["trackResults"]
  solved: number
  audio: boolean
  locked: boolean
  searchRef: RefObject<HTMLDivElement | null>
}

export function RunPanel({
  tracks,
  currentIndex,
  results,
  solved,
  audio,
  locked,
  searchRef,
}: Props) {
  useEffect(() => {
    if (locked) return
    function onKey(event: KeyboardEvent) {
      if (
        event.isComposing ||
        event.repeat ||
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        document.querySelector('[role="dialog"],[role="alertdialog"]') ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest("input,textarea,select")))
      )
        return
      const area = searchRef.current
      if (event.key === "/" && area) {
        event.preventDefault()
        area.querySelector("input")?.focus()
      }
      if (
        event.code === "Space" &&
        audio &&
        !(event.target instanceof Element && event.target.closest("button,a,summary"))
      ) {
        const play = area
          ?.closest(".play-surface")
          ?.querySelector<HTMLButtonElement>(".transport button:enabled")
        if (play) {
          event.preventDefault()
          play.click()
        }
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [locked, audio, searchRef])

  // Window long playlists around the active song without exposing future titles.
  const start = Math.max(0, Math.min(currentIndex - 2, tracks.length - 5))
  return (
    <aside className="play-surface run-panel" aria-label="Run progress">
      <div className="helper-row">
        <h2>This round</h2>
        <span className="hint">{solved} solved</span>
      </div>
      <ol start={start + 1}>
        {tracks.slice(start, start + 5).map((track, offset) => {
          const i = start + offset
          const current = i === currentIndex
          const result = i < currentIndex ? results[i] : undefined
          const correct = result?.status === "solved"
          const Icon = current ? Disc3 : !result ? LockKeyhole : correct ? Check : X
          return (
            <li key={i} aria-current={current ? "step" : undefined} className="track-row">
              <span className="order">{String(i + 1).padStart(2, "0")}</span>
              <span>{current ? "Guessing now" : result ? track.name : "Upcoming"}</span>
              {result && <small className={correct ? "positive" : ""}>{result.points} pts</small>}
              <Icon size={17} />
            </li>
          )
        })}
      </ol>
      <div className="key-guide">
        {audio && (
          <div>
            <kbd>Space</kbd>Play or pause
          </div>
        )}
        <div>
          <kbd>/</kbd>Focus search
        </div>
        <div>
          <kbd>↑ ↓</kbd>Browse suggestions
        </div>
        <div>
          <kbd>Enter</kbd>Select or submit
        </div>
      </div>
    </aside>
  )
}
