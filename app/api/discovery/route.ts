import { availableSongs } from "@/infrastructure/providers/discovery"

export async function GET() {
  return Response.json(await availableSongs(), {
    headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" },
  })
}
