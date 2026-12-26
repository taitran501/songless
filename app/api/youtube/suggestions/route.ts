import { NextRequest, NextResponse } from "next/server"
import discoveryCatalog from "@/data/catalog/discovery.json"
import { asDiscoveryTrack, discoverySchema } from "@/features/catalog/discovery"
import { getLocalTrackSuggestions } from "@/features/game/domain/suggestions"
import { CURATED_TRACKS } from "@/lib/curated-tracks"
import {
  dedupeGuessSuggestions,
  getGuessSuggestionSourcePriority,
  isRelevantGuessSuggestion,
} from "@/lib/guessing"
import { searchItunesSuggestions, searchYouTubeSuggestions } from "@/lib/youtube"

const DISCOVERY_TRACKS = (() => {
  const parsed = discoverySchema.safeParse(discoveryCatalog)
  return parsed.success ? parsed.data.map(asDiscoveryTrack) : []
})()

const LOCAL_CATALOG = [...CURATED_TRACKS, ...DISCOVERY_TRACKS]

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim()
  if (!q) return NextResponse.json({ error: "Query parameter q is required." }, { status: 400 })

  const localMatches = dedupeGuessSuggestions(getLocalTrackSuggestions(q, LOCAL_CATALOG))

  let ytMatches: Awaited<ReturnType<typeof searchYouTubeSuggestions>> = []
  try {
    const rawYt = await searchYouTubeSuggestions(q, 10)
    ytMatches = dedupeGuessSuggestions(
      rawYt
        .filter((item) => Boolean(item?.uri) && isRelevantGuessSuggestion(q, item))
        .sort(
          (left, right) =>
            getGuessSuggestionSourcePriority(right) - getGuessSuggestionSourcePriority(left)
        )
    )
  } catch {
    ytMatches = []
  }

  let merged = dedupeGuessSuggestions([...localMatches, ...ytMatches])

  if (merged.length < 6) {
    try {
      const rawItunes = await searchItunesSuggestions(q, 10)
      const itunesMatches = rawItunes.filter(
        (item) => Boolean(item?.uri) && isRelevantGuessSuggestion(q, item)
      )
      merged = dedupeGuessSuggestions([...merged, ...itunesMatches])
    } catch {
      // Keep local and YouTube suggestions when iTunes fallback fails.
    }
  }

  return NextResponse.json(merged.slice(0, 10), {
    headers: { "Cache-Control": "public, max-age=300" },
  })
}
