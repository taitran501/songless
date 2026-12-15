import { NextRequest, NextResponse } from "next/server"
import { CURATED_TRACKS } from "@/lib/curated-tracks"
import { getLocalTrackSuggestions } from "@/features/game/domain/suggestions"

// Compatibility route for cached clients. New clients query the same index locally.
export function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim()
  if (!q) return NextResponse.json({ error: "Query parameter q is required." }, { status: 400 })
  return NextResponse.json(getLocalTrackSuggestions(q, CURATED_TRACKS))
}
