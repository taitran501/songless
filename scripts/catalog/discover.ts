import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs"
import { createHash } from "node:crypto"
import { setTimeout as wait } from "node:timers/promises"
import { CURATED_SONG_SEEDS } from "@/lib/curated-song-seeds"
import { fetchAllLiveCharts } from "@/lib/public-charts"

const dir = ".audio-start-cache/discovery"
const failures: string[] = []
const blocked = new Set<string>()
async function query(url: string) {
  const file = dir + "/" + createHash("sha256").update(url).digest("hex") + ".json"
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < 86400000)
    return JSON.parse(readFileSync(file, "utf8"))
  const host = new URL(url).host
  if (blocked.has(host)) return {}
  for (let i = 0; i < 2; i++) {
    await wait(1100 * (i + 1))
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(7000),
        headers: { "User-Agent": "SonglessCatalog/1.0 (https://github.com/taitran501/songless)" },
      })
      if ([401, 403, 429].includes(response.status)) blocked.add(host)
      if (!response.ok) throw new Error(String(response.status))
      const data = await response.json()
      if (data.error) throw new Error(String(data.error.code))
      writeFileSync(file, JSON.stringify(data))
      return data
    } catch (error) {
      if (i || blocked.has(host)) {
        failures.push(host + ": " + String(error))
        if (failures.filter((f) => f.startsWith(host)).length >= 3) blocked.add(host)
        break
      }
    }
  }
  return {}
}

async function discover() {
  mkdirSync(dir, { recursive: true })
  const charts = await fetchAllLiveCharts()
  for (const key of ["vpop", "usuk", "rap"] as const) {
    const chartFile = dir + "/charts-" + key + ".json"
    if (charts[key].length) writeFileSync(chartFile, JSON.stringify(charts[key]))
    else if (existsSync(chartFile) && Date.now() - statSync(chartFile).mtimeMs < 86400000) {
      failures.push("Using cached chart candidates for " + key)
      charts[key] = JSON.parse(readFileSync(chartFile, "utf8"))
    } else failures.push("No classified chart candidates for " + key)
  }
  const report = []
  for (const [genre, q] of [
    ["vpop", "vpop"],
    ["usuk", "pop"],
    ["rap", "rap"],
  ] as const) {
    const open = await query(
      "https://api.openverse.org/v1/audio/?" +
        new URLSearchParams({ q, category: "music", license: "cc0,by", page_size: "20" })
    )
    const found = (open.results ?? []).map((t: Record<string, string>) => ({
      name: t.title,
      artists: t.creator,
      source: t.foreign_landing_url,
      license: t.license_url,
      id: t.id,
    }))
    const commons = found.length
      ? {}
      : await query(
          "https://commons.wikimedia.org/w/api.php?" +
            new URLSearchParams({
              action: "query",
              generator: "search",
              gsrsearch: q + " filetype:audio",
              gsrnamespace: "6",
              gsrlimit: "10",
              prop: "imageinfo",
              iiprop: "url|extmetadata",
              format: "json",
              formatversion: "2",
            })
        )
    type FilePage = {
      title: string
      imageinfo?: { descriptionurl: string; extmetadata?: Record<string, { value: string }> }[]
    }
    const extra = (commons.query?.pages ?? []).flatMap((page: FilePage) => {
      const file = page.imageinfo?.[0]
      const license = file?.extmetadata?.LicenseShortName?.value
      if (!file || !license || !/^(CC0|CC BY (3|4)\.0)$/.test(license)) return []
      return [
        {
          name: page.title,
          artists: file.extmetadata?.Artist?.value.replace(/<[^>]*>/g, ""),
          source: file.descriptionurl,
          license,
          id: page.title,
        },
      ]
    })
    const seen = new Set<string>()
    const candidates = [...found, ...extra, ...charts[genre]]
      .filter((t) => {
        const id = (t.name + "|" + t.artists).trim().toLowerCase()
        if (!t.name || !t.artists || seen.has(id)) return false
        seen.add(id)
        return true
      })
      .slice(0, 30)
    report.push({
      genre,
      chartCount: charts[genre].length,
      openCount: found.length,
      commonsCount: extra.length,
      candidates,
    })
  }
  const existing = []
  for (const { id, name, artists } of CURATED_SONG_SEEDS) {
    const queryText = 'recording:"' + name + '" AND artist:"' + artists + '"'
    const data = await query(
      "https://musicbrainz.org/ws/2/recording/?" +
        new URLSearchParams({ query: queryText, fmt: "json", limit: "1" })
    )
    existing.push({
      id,
      checked: Array.isArray(data.recordings),
      candidateRecordingId: data.recordings?.[0]?.id ?? null,
    })
  }
  writeFileSync(dir + "/report.json", JSON.stringify({ report, existing, failures }, null, 2))
  console.log(
    report.map(({ candidates, ...r }) => ({ ...r, candidates: candidates.length })),
    {
      catalogSize: existing.length,
      checked: existing.filter((r) => r.checked).length,
      possibleMatches: existing.filter((r) => r.candidateRecordingId).length,
      failures,
    }
  )
}
discover().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
