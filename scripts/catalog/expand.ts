import { writeFileSync, renameSync } from "node:fs"
import { genres, distinctSongs, type Song } from "@/features/catalog/discovery"
import { matchSongs } from "@/features/catalog/match-song"
import { querySongs } from "@/infrastructure/providers/wikidata"
import { checkVideos } from "@/infrastructure/providers/youtube-embed"
import { cachedLookup } from "./embeds"

async function expand() {
  const catalog: Song[] = []
  for (const genre of genres) {
    const rows = await querySongs(genre, AbortSignal.timeout(60000))
    const ids = [...new Set(rows.map((r) => r.video))]
    const embeds = await checkVideos(ids, AbortSignal.timeout(120000), cachedLookup)
    const songs = matchSongs(rows, embeds, genre)
    console.log({ genre, videos: ids.length, checked: embeds.size, matched: songs.length })
    if (embeds.size < ids.length * 0.9) throw new Error("Incomplete video checks")
    catalog.push(...songs)
  }
  const songs = distinctSongs(catalog)
  for (const genre of genres) {
    const count = songs.filter((s) => s.genre === genre).length
    if (count < 5) throw new Error("Insufficient tracks for " + genre)
    console.log(genre, count)
  }
  const path = "data/catalog/discovery.json"
  writeFileSync(
    path + ".tmp",
    "[\n" + songs.map((s) => "  " + JSON.stringify(s)).join(",\n") + "\n]\n"
  )
  renameSync(path + ".tmp", path)
}
expand().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
