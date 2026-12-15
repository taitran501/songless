import type { SongRow } from "@/infrastructure/providers/wikidata"
import type { Embed } from "@/infrastructure/providers/youtube-embed"
import type { TrackGenre } from "@/lib/tracks"
import { hasVariantQualifier, sourcePriority } from "@/lib/youtube"
import { distinctSongs, songSchema, type Song } from "./discovery"
import { CURATED_SONG_SEEDS } from "@/lib/curated-song-seeds"

import { normalizeMatchText, titleKey } from "@/lib/song-title"
function phrase(text: string, part: string) {
  return !!part && (" " + text + " ").includes(" " + part + " ")
}
function matchesArtist(artist: string, video: Embed, channelOnly = false) {
  const channel = normalizeMatchText(video.author_name.replace(/vevo$/i, ""))
  return artist.split(/\s+[-–—]\s+/).some((name) => {
    const key = normalizeMatchText(name)
    return (
      (!channelOnly && phrase(normalizeMatchText(video.title), key)) ||
      phrase(channel, key) ||
      (key.length >= 4 && channel.replace(/ /g, "") === key.replace(/ /g, ""))
    )
  })
}
export function matchSongs(rows: SongRow[], videos: Map<string, Embed | null>, genre: TrackGenre) {
  const candidates = new Map<string, Song>()
  for (const row of rows) {
    const embed = videos.get(row.video)
    if (!embed) continue
    const title = titleKey(row.title, genre)
    const label = normalizeMatchText(embed.title)
    const segments = embed.title.split(/\s+[-–—]\s+|\||[([]|\b(?:feat\.?|ft\.?|featuring)\s/i)
    if (
      !segments.some((seg) => titleKey(seg.trim(), genre) === title) &&
      !label.endsWith(" " + title)
    )
      continue
    if (!title || hasVariantQualifier(label, title)) continue
    if (
      /\b(full album|album|shorts|snippet|preview|trailer|compilation)\b/.test(
        label.replace(title, "")
      )
    )
      continue
    const artist = row.artist.replace(/\s*\(ca sĩ\)$/i, "")
    if (!matchesArtist(artist, embed)) continue
    const key = row.song + "|" + row.video
    const song: Song = candidates.get(key) ?? {
      song: row.song,
      title: row.title,
      video: row.video,
      genre,
      credits: [],
    }
    if (!song.credits.some((c) => c.id === row.performer))
      song.credits.push({ id: row.performer, name: artist })
    if (songSchema.safeParse(song).success) candidates.set(key, song)
  }
  const score = (s: Song) => sourcePriority(videos.get(s.video)!.title)
  const matched = [...candidates.values()].filter((song) => {
    const embed = videos.get(song.video)!
    return hasLeadArtist(song, embed) && !isCurated(song)
  })
  return distinctSongs(
    matched.sort((a, b) => score(b) - score(a) || a.video.localeCompare(b.video))
  )
}

// A featured artist alone is weak evidence for the identity of a recording.
function hasLeadArtist(song: Song, video: Embed) {
  if (song.credits.some((c) => matchesArtist(c.name, video, true))) return true
  if (!/\b(?:official|original mix)\b/i.test(video.title)) return false
  const lead = normalizeMatchText(video.title.split(/\b(?:ft|feat|featuring)\b/i)[0])
  return song.credits.some((c) => phrase(lead, normalizeMatchText(c.name)))
}

function isCurated(song: Song) {
  const title = titleKey(song.title, song.genre)
  return CURATED_SONG_SEEDS.some(
    (seed) =>
      seed.videoId === song.video ||
      (titleKey(seed.name, song.genre) === title &&
        song.credits.some((c) =>
          phrase(normalizeMatchText(seed.artists), normalizeMatchText(c.name))
        ))
  )
}
