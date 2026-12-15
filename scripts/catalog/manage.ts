import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from "node:fs"
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { resolve, dirname } from "node:path"
import { z } from "zod"
import { detectAudioStart } from "@/lib/audio-start-detector"
import { sourceSchema, validateCatalog, asGameTrack } from "@/features/catalog/manifest"
import { getEligibleLyricsSnippetIndices } from "@/lib/lyrics-clues"

const [command, input] = process.argv.slice(2)
const dir = ".audio-start-cache/review"
const destination = "data/catalog/published.json"
const digest = (data: Buffer | string) => createHash("sha256").update(data).digest("hex")
function save(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path + ".tmp", JSON.stringify(value, null, 2) + "\n")
  renameSync(path + ".tmp", path)
}
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"))
const imported = sourceSchema.extend({ file: z.string().min(1), hash: z.string() })
const review = imported.extend({
  status: z.literal("approved"),
  audioStartMs: z.number().int().nonnegative(),
  audioBand: z.enum(["easy", "medium", "hard"]),
  hasVocal: z.literal(true),
  titleLeak: z.literal(false),
  reason: z.string().min(1),
})
function probe(file: string) {
  return Math.floor(
    Number(
      execFileSync(
        "ffprobe",
        [
          "-v",
          "error",
          "-select_streams",
          "a:0",
          "-show_entries",
          "stream=duration",
          "-of",
          "csv=p=0",
          file,
        ],
        { encoding: "utf8" }
      ).trim()
    ) * 1000
  )
}
function verify(file: string, hash: string) {
  if (digest(readFileSync(file)) !== hash)
    throw new Error("Source changed since import. Repeat review.")
}
function processBatch() {
  if (command === "import") {
    if (!input) throw new Error("Provide the path to a JSON array of reviewed sources")
    const rows = sourceSchema
      .extend({ file: z.string().min(1) })
      .array()
      .nonempty()
      .parse(read(input))
    save(
      dir + "/import.json",
      rows.map((row) => {
        const file = resolve(dirname(input), row.file)
        return { ...row, file, hash: digest(readFileSync(file)) }
      })
    )
    return
  }
  if (command === "analyze") {
    const rows = imported.array().parse(read(dir + "/import.json"))
    save(
      dir + "/proposals.json",
      rows.map((row) => {
        verify(row.file, row.hash)
        const samples = execFileSync(
          "ffmpeg",
          [
            "-v",
            "error",
            "-i",
            row.file,
            "-t",
            "90",
            "-vn",
            "-ac",
            "1",
            "-ar",
            "22050",
            "-f",
            "f32le",
            "-",
          ],
          { maxBuffer: 10000000 }
        )
        const detection = detectAudioStart(new Float32Array(Uint8Array.from(samples).buffer))
        return {
          ...row,
          detection,
          status: "needs_review",
          audioStartMs: Math.round(detection.detectedAudioStartSeconds * 1000),
          audioBand: "unrated",
          hasVocal: false,
          titleLeak: true,
          reason: "",
        }
      })
    )
    return
  }
  const manifest = read(destination)
  let entries = validateCatalog(manifest.tracks)
  if (command === "publish") {
    const batch = review
      .array()
      .nonempty()
      .parse(read(input || dir + "/approved.json"))
    const assets = new Map<string, Buffer>()
    const added = batch.map((row) => {
      const { file, audioBand, audioStartMs, hasVocal, titleLeak, reason, ...metadata } = row
      verify(file, row.hash)
      const durationMs = probe(file)
      const data = execFileSync("ffmpeg", [
        "-v",
        "error",
        "-ss",
        String(audioStartMs / 1000),
        "-i",
        file,
        "-t",
        "15",
        "-vn",
        "-map_metadata",
        "-1",
        "-ac",
        "2",
        "-ar",
        "44100",
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "128k",
        "-f",
        "mp3",
        "-",
      ])
      const playbackUrl = "/clips/" + digest(data) + ".mp3"
      assets.set("public" + playbackUrl, data)
      return {
        ...metadata,
        audioStartMs,
        durationMs,
        playbackUrl,
        difficulty: {
          trackKey: row.id,
          cohort: "global_mixed",
          audioBand,
          lyricsBand: row.lyricsBand,
          calibrationStatus: "editorial",
          observations: 0,
          firstAttemptRate: 0,
          solveByAttempt4Rate: 0,
          failRate: 0,
          medianAttempt: null,
          recognitionWindow: { startSeconds: audioStartMs / 1000, hasVocal, titleLeak, reason },
        },
      }
    })
    entries = validateCatalog([
      ...entries.filter((old) => !added.some((item) => item.id === old.id)),
      ...added,
    ])
    mkdirSync("public/clips", { recursive: true })
    for (const [path, data] of assets) writeFileSync(path, data)
  }
  for (const entry of entries) {
    const path = "public" + entry.playbackUrl
    if (path !== "public/clips/" + digest(readFileSync(path)) + ".mp3" || probe(path) < 14900)
      throw new Error("Invalid clip " + path)
  }
  const version = entries.length ? digest(JSON.stringify(entries)) : "empty"
  if (command === "publish") save(destination, { version, tracks: entries })
  else if (version !== manifest.version) throw new Error("Manifest checksum mismatch")
  const counts = ["vpop", "usuk", "rap"].map((genre) => {
    const pool = entries.filter((t) => t.genre === genre)
    return {
      genre,
      total: pool.length,
      mediumArtists: new Set(
        pool
          .filter((t) => t.difficulty.audioBand === "medium")
          .map((t) => t.artists.join(", ").toLowerCase())
      ).size,
      mediumAudio: pool.filter((t) => t.difficulty.audioBand === "medium").length,
      mediumLyrics: pool.filter(
        (t) =>
          t.difficulty.lyricsBand === "medium" &&
          getEligibleLyricsSnippetIndices(asGameTrack(t)).length
      ).length,
    }
  })
  console.table(counts)
  if (counts.some((c) => c.mediumArtists < 5 || c.mediumLyrics < 2)) {
    console.warn("Insufficient tracks for activation. Keep NEXT_PUBLIC_APPROVED_CATALOG disabled.")
    if (process.env.NEXT_PUBLIC_APPROVED_CATALOG === "1") process.exitCode = 1
  }
  const discovery = ".audio-start-cache/discovery/report.json"
  if (command === "report" && existsSync(discovery)) {
    const { report, failures, existing } = read(discovery)
    console.table(
      report.map((item: { genre: string; candidates: unknown[] }) => ({
        genre: item.genre,
        candidates: item.candidates.length,
      }))
    )
    console.log({
      seeds: existing.length,
      checked: existing.filter((r: { checked: boolean }) => r.checked).length,
      possibleMatches: existing.filter(
        (r: { candidateRecordingId: string | null }) => r.candidateRecordingId
      ).length,
      approvedClips: entries.length,
    })
    console.log("Discovery errors", failures)
  }
}
processBatch()
