import { CircleHelp, AudioLines, Headphones, Search, SkipForward } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

export function Brand() {
  return (
    <span className="wordmark">
      <span>
        <AudioLines strokeWidth={2.8} size={24} />
      </span>
      Songless<span className="sr-only"> Unlimited</span>
    </span>
  )
}

export function HowToPlay() {
  return (
    <Dialog>
      <DialogTrigger className="simple-link" aria-label="How to play">
        <CircleHelp size={19} />
        <span>How to play</span>
      </DialogTrigger>
      <DialogContent className="music-dialog">
        <DialogTitle>How to play</DialogTitle>
        <DialogDescription>Guess each song in six tries or fewer.</DialogDescription>
        <div className="instructions">
          <Headphones />
          <p>
            <strong>Listen or read.</strong> Play the clip as often as you like, or read the lyric
            clue.
          </p>
          <Search />
          <p>
            <strong>Guess the title.</strong> Type it or pick a suggestion, then submit. An artist
            name alone won’t count.
          </p>
          <SkipForward />
          <p>
            <strong>Need more?</strong> A wrong guess or a skip uses one try and reveals a longer
            clip or more lyrics. Later clues show the title pattern and artist.
          </p>
        </div>
        <p className="hint">
          A first-try solve earns 100 points. Each extra clue lowers the reward. The last try is
          worth 10 points.
        </p>
      </DialogContent>
    </Dialog>
  )
}

export function Vinyl() {
  return (
    <svg className="vinyl" viewBox="0 0 360 280" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="wax">
          <stop stopColor="#373050" />
          <stop offset=".46" stopColor="#121122" />
          <stop offset=".8" stopColor="#27233F" />
          <stop offset="1" stopColor="#100F21" />
        </radialGradient>
        <linearGradient id="glint" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#bcb7ff" stopOpacity=".5" />
          <stop offset=".5" stopColor="#bcb7ff" stopOpacity="0" />
          <stop offset="1" stopColor="#bcb7ff" stopOpacity=".36" />
        </linearGradient>
        <path id="shine" d="M0 -15Q1 0 13 0Q1 0 0 15Q-1 0 -13 0Q-1 0 0 -15Z" />
      </defs>
      <g transform="translate(198 149) rotate(-14)">
        <circle cy="9" r="119" fill="#3115a9" opacity=".48" />
        <circle r="118" fill="url(#wax)" stroke="#100f21" strokeWidth="4" />
        <circle r="116" stroke="#aea7e3" opacity=".48" strokeWidth="1.4" />
        {Array.from({ length: 22 }, (_, i) => (
          <circle
            key={i}
            r={49 + 3 * i}
            stroke="#a5a0e0"
            strokeOpacity={i % 5 === 0 ? 0.32 : 0.12}
          />
        ))}
        <path
          d="M0 0L-109 -38A115 115 0 0 1 -46 -105ZM0 0L109 38A115 115 0 0 1 46 105Z"
          fill="url(#glint)"
        />
        <path
          d="M-104 -14a105 105 0 0 1 34 -64M74 64a98 98 0 0 1 -30 23"
          stroke="#fff"
          strokeOpacity=".5"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle r="46" fill="#ff9879" stroke="#131125" strokeWidth="3" />
        <circle r="38" stroke="#ea694e" strokeWidth="1.3" />
        <path d="M-38 0Q-28 -14 -17 0T5 0T27 0T38 0" stroke="#ffd998" strokeWidth="7" />
        <circle r="7" fill="#16142d" stroke="#fff0d5" strokeWidth="3" />
      </g>
      <g fill="#fff6bb">
        <use href="#shine" x="81" y="59" />
        <use href="#shine" transform="translate(312 212) scale(.8)" />
        <use href="#shine" transform="translate(44 182) scale(.55)" />
      </g>
      <g stroke="#cec5ff" strokeWidth="4" strokeLinecap="round">
        <path d="M104 229l-16 16M90 214l-23 10M111 36l-5 -11M308 67l15 -16" />
      </g>
      <g transform="translate(48 121) rotate(12)" fill="#a1f0d9">
        <ellipse rx="10" ry="7" transform="rotate(-28)" />
        <path d="M5 0v-38l34 -8v35h-5v-24l-24 6V0z" />
        <ellipse cx="30" cy="-10" rx="10" ry="7" transform="rotate(-26 30 -10)" />
      </g>
      <g transform="translate(283 44) rotate(-24)" fill="#ffd99b">
        <ellipse rx="9" ry="6" />
        <path d="M5 0v-32h5q2 9 12 10v7q-9 -1 -12 -5V0Z" />
      </g>
    </svg>
  )
}
