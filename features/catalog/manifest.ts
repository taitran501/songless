import { z } from "zod"
import { isClipUrl, type GameTrack } from "@/lib/tracks"
import { trackDifficultyProfileSchema, isRecognitionWindowApproved } from "@/lib/track-difficulty"

const https = z.string().url().startsWith("https://")
export const sourceSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]+$/i),
  title: z.string().trim().min(1),
  artists: z.array(z.string().trim().min(1)).nonempty(),
  genre: z.enum(["vpop", "usuk", "rap"]),
  provider: z.string().min(1),
  sourceUrl: https,
  recordingId: z.string().min(1).optional(),
  youtubeIds: z.array(z.string().regex(/^[\w-]{11}$/)).default([]),
  license: z.enum(["CC0-1.0", "CC-BY-3.0", "CC-BY-4.0", "direct"]),
  evidence: https,
  attribution: z.string().trim().min(1),
  rightsVerified: z.literal(true),
  lyricsSnippets: z.array(z.string().min(1)).default([]),
  lyricsEvidence: https.optional(),
  lyricsBand: z.enum(["easy", "medium", "hard", "unrated"]).default("unrated"),
})
export const publishedSchema = sourceSchema
  .extend({
    playbackUrl: z.string().refine(isClipUrl),
    audioStartMs: z.number().int().nonnegative(),
    durationMs: z.number().int().positive(),
    hash: z.string().regex(/^[a-f0-9]{64}$/),
    difficulty: trackDifficultyProfileSchema,
    status: z.literal("approved"),
  })
  .strict()
  .superRefine((entry, ctx) => {
    if (
      entry.id !== entry.difficulty.trackKey ||
      !isRecognitionWindowApproved(entry.difficulty) ||
      entry.difficulty.recognitionWindow?.startSeconds !== entry.audioStartMs / 1000 ||
      entry.durationMs < entry.audioStartMs + 15000 ||
      (entry.lyricsSnippets.length && !entry.lyricsEvidence)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Review, lyrics evidence or recognition window is invalid",
      })
    }
  })
export type PublishedTrack = z.infer<typeof publishedSchema>

export function validateCatalog(raw: unknown) {
  const entries = z.array(publishedSchema).parse(raw)
  const keys = new Set<string>()
  for (const entry of entries) {
    const identity = [entry.title, ...entry.artists, entry.durationMs]
      .join("|")
      .normalize("NFKC")
      .toLowerCase()
    const ids = [
      "id:" + entry.id,
      "hash:" + entry.hash,
      "track:" + identity,
      "url:" + entry.playbackUrl,
      ...entry.youtubeIds.map((id) => "yt:" + id),
    ]
    if (entry.recordingId) ids.push("recording:" + entry.recordingId)
    for (const id of ids) {
      if (keys.has(id)) throw new Error("Duplicate catalog entry " + id)
      keys.add(id)
    }
  }
  return entries
}

export function asGameTrack(entry: PublishedTrack): GameTrack {
  return {
    challengeId: entry.id,
    uri: "clip:" + entry.id,
    source: "clip",
    name: entry.title,
    artists: entry.artists.join(", "),
    genre: entry.genre,
    genreEvidence: "allowlist",
    preview_url: entry.playbackUrl,
    albumImage: null,
    duration_ms: 15000,
    dailyEligible: true,
    sourceType: "official_audio",
    lyricsSnippets: entry.lyricsSnippets,
    // The approved offset was applied during encoding.
    audioStartSeconds: 0,
    audioFirstManifest: true,
    audioAnalysisStatus: "approved",
  }
}
