import { NextRequest, NextResponse } from "next/server"
import { YouTubeError } from "@/lib/youtube"
import { searchYouTubeVideo } from "@/infrastructure/providers/youtube-data"

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const title = searchParams.get("title")
    const artists = searchParams.get("artists")
    const rawExcludedVideoIds = [
      ...searchParams.getAll("excludeVideoId"),
      ...searchParams.getAll("excludeVideoIds").flatMap((value) => {
        try {
          const parsed: unknown = JSON.parse(value)
          if (Array.isArray(parsed)) return parsed.map(String)
        } catch {
          // Treat a non-JSON plural value as a comma-separated list below.
        }
        return value.split(",")
      }),
    ]
    const excludeVideoIds = [
      ...new Set(
        rawExcludedVideoIds
          .map((videoId) => videoId.trim())
          .filter((videoId) => /^[a-zA-Z0-9_-]{6,32}$/.test(videoId))
      ),
    ].slice(0, 8)

    if (!title || !artists) {
      return NextResponse.json(
        { error: "Query parameters 'title' and 'artists' are required." },
        { status: 400 }
      )
    }
    if (title.length > 200 || artists.length > 200) {
      return NextResponse.json({ error: "Track title and artists are too long." }, { status: 400 })
    }

    return NextResponse.json(await searchYouTubeVideo(title, artists, { excludeVideoIds }))
  } catch (error) {
    if (error instanceof YouTubeError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }

    console.error("YouTube search failed:", error)
    return NextResponse.json(
      { error: "Internal server error during YouTube search." },
      { status: 500 }
    )
  }
}
