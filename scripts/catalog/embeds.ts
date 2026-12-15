import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { embedSchema, lookup, type Embed } from "@/infrastructure/providers/youtube-embed"

const dir = ".audio-start-cache/embeds"

export async function cachedLookup(id: string, signal: AbortSignal): Promise<Embed | null> {
  mkdirSync(dir, { recursive: true })
  if (!/^[\w-]{11}$/.test(id)) return null
  const file = dir + "/" + id + ".json"
  try {
    if (Date.now() - statSync(file).mtimeMs < 86_400_000)
      return embedSchema.nullable().parse(JSON.parse(readFileSync(file, "utf8")))
  } catch {
    /* Missing or invalid cache. */
  }
  const data = await lookup(id, signal)
  writeFileSync(file, JSON.stringify(data))
  return data
}
