import { Button } from "@/components/ui/button"
import type { useDiscovery } from "@/features/game/application/use-discovery"
import type { TrackGenre } from "@/lib/tracks"

export function DiscoverySection({
  discovery,
  genres,
  labels,
  disabled,
  start,
}: {
  discovery: ReturnType<typeof useDiscovery>
  genres: TrackGenre[]
  labels: Record<TrackGenre, string>
  disabled: boolean
  start: (genre: TrackGenre) => void
}) {
  return (
    <section className="mt-5 flex flex-col gap-4 rounded-3xl border border-emerald-300/20 bg-[#090d16]/75 p-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="font-display text-xl font-bold text-white">Discovery Mix</h2>
        <p className="mt-1 text-sm text-[#a8b0bf]">
          Five songs at mixed difficulty. Play without affecting your practice streak.
        </p>
        <p className="mt-1 text-xs text-[#8f9aaa]">YouTube videos may show song titles.</p>
      </div>
      {discovery.failed ? (
        <Button variant="outline" onClick={discovery.retry}>
          Retry loading mixes
        </Button>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:min-w-72">
          {genres.map((genre) => {
            const count = discovery.songs.filter((song) => song.genre === genre).length
            return (
              <button
                key={genre}
                type="button"
                aria-label={"Mix " + labels[genre]}
                disabled={count < 5 || disabled}
                onClick={() => start(genre)}
                className="rounded-xl border border-emerald-300/20 bg-emerald-300/5 px-3 py-3 text-sm font-bold text-white hover:bg-emerald-300/10 disabled:opacity-60"
              >
                {labels[genre]}
                <span className="mt-1 block text-xs font-normal text-emerald-300">
                  {count ? count + " songs" : "Loading…"}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
