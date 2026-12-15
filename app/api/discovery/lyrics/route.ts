import { z } from "zod"
import { availableSongs } from "@/infrastructure/providers/discovery"
import { buildDiscoveryLyrics } from "@/features/catalog/lyrics-discovery"

const requestSchema = z.object({
  seed: z.string().min(1).max(128),
  recent: z.array(z.string().regex(/^Q\d{1,16}$/)).max(512),
})

export async function POST(request: Request) {
  const data = requestSchema.safeParse(await request.json().catch(() => null))
  if (!data.success) return new Response(null, { status: 400 })
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(9500)])
    const tracks = await buildDiscoveryLyrics(
      await availableSongs(),
      data.data.seed,
      data.data.recent,
      signal
    )
    if (tracks.length)
      return Response.json(tracks, { headers: { "Cache-Control": "private, no-store" } })
  } catch {
    // The player can use the reviewed Quick Mix if the live source is unavailable.
  }
  return new Response(null, { status: 503 })
}
