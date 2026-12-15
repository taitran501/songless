import { setTimeout as wait } from "node:timers/promises"
import { z } from "zod"

export const embedSchema = z.object({ title: z.string().min(1), author_name: z.string().min(1) })
export type Embed = z.infer<typeof embedSchema>

export async function lookup(id: string, signal: AbortSignal): Promise<Embed | null> {
  if (!/^[\w-]{11}$/.test(id)) return null
  await wait(300)
  const params = new URLSearchParams({
    url: "https://www.youtube.com/watch?v=" + id,
    format: "json",
  })
  const response = await fetch("https://www.youtube.com/oembed?" + params, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    cache: "no-store",
  })
  if (!response.ok && ![400, 401, 404, 410].includes(response.status))
    throw new Error("oEmbed HTTP " + response.status)
  return response.ok ? embedSchema.parse(await response.json()) : null
}

export async function checkVideos(ids: string[], signal: AbortSignal, fetchEmbed = lookup) {
  const results = new Map<string, Embed | null>()
  const queue = new Set(ids).values()
  let errors = 0
  async function worker() {
    while (errors < 5 && !signal.aborted) {
      const item = queue.next()
      if (item.done) return
      try {
        results.set(item.value, await fetchEmbed(item.value, signal))
      } catch (error) {
        console.warn(item.value, String(error))
        errors += String(error).includes("429") ? 5 : 1
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return results
}
