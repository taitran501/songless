import { z } from "zod"
import type { TrackGenre } from "@/lib/tracks"

const value = z.object({ value: z.string().trim().min(1) }).transform((v) => v.value)
const entity = value.transform((uri) => uri.split("/").pop()!).pipe(z.string().regex(/^Q\d+$/))
const binding = z.object({
  song: entity,
  performer: entity,
  video: value.pipe(z.string().regex(/^[\w-]{11}$/)),
  title: value,
  artist: value,
})
export type SongRow = z.infer<typeof binding>

// P175 performer, P1651 video, P407 language, P136 genre, P27/P495 citizenship/origin.
// Sitelinks approximate familiarity, not game difficulty. Query Vietnamese language and
// citizenship separately because either statement may be missing.
export function songQueries(genre: TrackGenre, limit = 400) {
  if (genre === "vpop")
    return [
      `SELECT DISTINCT ?song ?title ?performer ?artist ?video WHERE {
 ?song wdt:P407 wd:Q9199 .
 ?song wdt:P175 ?performer; wdt:P1651 ?video; rdfs:label ?title.
 ?performer rdfs:label ?artist .
 FILTER(lang(?title)="vi" && lang(?artist)="vi")
} LIMIT ${limit}`,
      `SELECT DISTINCT ?song ?title ?performer ?artist ?video WHERE { ?performer wdt:P27 wd:Q881. ?song wdt:P175 ?performer; wdt:P1651 ?video; rdfs:label ?title . FILTER (lang(?title)="vi") ?performer rdfs:label ?artist . FILTER (lang(?artist)="vi") } LIMIT ${limit}`,
    ]
  const genres =
    genre === "rap"
      ? "wd:Q11401 wd:Q6010 wd:Q2913982 wd:Q2572585 wd:Q753679"
      : "wd:Q37073 wd:Q1298934 wd:Q484641"
  return [
    `SELECT DISTINCT ?song ?title ?performer ?artist ?video ?links WHERE {
 hint:Query hint:optimizer "None" .
 VALUES ?genre { ${genres} }
 ?song wdt:P136 ?genre ; wdt:P1651 ?video ; wdt:P407 wd:Q1860 ; wikibase:sitelinks ?links .
 FILTER (?links >= 5)
 ?song wdt:P175 ?performer .
 VALUES ?country { wd:Q30 wd:Q145 }
 ?performer wdt:P27|wdt:P495 ?country .
 ?song rdfs:label ?title .
 FILTER(lang(?title)="en")
 ?performer rdfs:label ?artist .
 FILTER(lang(?artist)="en")
} ORDER BY DESC(?links) ?song ?video LIMIT ${limit}`,
  ]
}

export async function querySongs(genre: TrackGenre, signal: AbortSignal) {
  const rows: SongRow[] = []
  for (const query of songQueries(genre)) {
    const response = await fetch(
      "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(query),
      {
        headers: { "User-Agent": "SonglessCatalog/1.0 (https://github.com/taitran501/songless)" },
        signal,
        cache: "no-store",
      }
    )
    if (!response.ok) throw new Error(`Wikidata ${genre} HTTP ${response.status}`)
    const body = await response.json()
    for (const row of body.results.bindings) {
      const parsed = binding.safeParse(row)
      if (parsed.success) rows.push(parsed.data)
    }
  }
  if (!rows.length) throw new Error("No usable Wikidata records")
  return rows
}
