import { getRedisClient } from "@/infrastructure/storage/redis"
import { genres, discoverySchema, distinctSongs, type Song } from "@/features/catalog/discovery"
import { matchSongs } from "@/features/catalog/match-song"
import { querySongs } from "./wikidata"
import { checkVideos } from "./youtube-embed"
import bootstrap from "@/data/catalog/discovery.json"

const catalogKey = "songless:discovery:v1"
const fallback = discoverySchema.parse(bootstrap)
type Database = Pick<NonNullable<ReturnType<typeof getRedisClient>>, "get" | "set">
function usable(songs: Song[]) {
  return genres.every((g) => songs.filter((s) => s.genre === g).length >= 5)
}

export async function loadCatalog(db: Database | null = getRedisClient()) {
  if (!db) return fallback
  const saved = discoverySchema.safeParse(await db.get(catalogKey))
  if (!saved.success) return fallback
  const songs = distinctSongs(saved.data)
  return usable(songs) ? songs : fallback
}

export async function refreshCatalog(day: number, db: Database | null = getRedisClient()) {
  if (!db) throw new Error("Storage unavailable")
  const genre = genres[day % genres.length]
  const signal = AbortSignal.timeout(50000)
  const rows = await querySongs(genre, signal)
  // Check whole songs together so variants compete within the same batch.
  const ids = [...new Set(rows.map((r) => r.song))]
  const offset = (Math.floor(day / genres.length) * 25) % ids.length
  const batch = new Set([...ids.slice(offset), ...ids.slice(0, offset)].slice(0, 25))
  const selected = rows.filter((row) => batch.has(row.song))
  const videos = [...new Set(selected.map((r) => r.video))]
  const checks = await checkVideos(videos, signal)
  if (checks.size < videos.length * 0.9) throw new Error("Incomplete checks")
  const verified = matchSongs(selected, checks, genre)
  const prior = await loadCatalog(db)
  // A transient error has no map entry. Only retire videos we could actually check.
  const retained = prior.filter((s) => s.genre !== genre || !checks.has(s.video))
  const songs = distinctSongs([...retained, ...verified])
  if (!verified.length || !usable(songs)) throw new Error("Insufficient matches")
  await db.set(catalogKey, songs)
  return { genre, checked: checks.size, matched: verified.length, total: songs.length }
}

export async function availableSongs() {
  try {
    return await loadCatalog()
  } catch {
    return fallback
  }
}
