import { refreshCatalog } from "@/infrastructure/providers/discovery"

export const maxDuration = 60
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return Response.json({ error: "Cron not configured" }, { status: 503 })
  if (request.headers.get("authorization") !== "Bearer " + secret)
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  try {
    return Response.json(await refreshCatalog(Math.floor(Date.now() / 86_400_000)))
  } catch (error) {
    console.error("[Discovery refresh]", error)
    return Response.json({ error: "Discovery refresh unavailable" }, { status: 503 })
  }
}
