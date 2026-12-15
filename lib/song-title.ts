import type { TrackGenre } from "@/lib/tracks"

const digits = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"]
export function titleKey(title: string, genre: TrackGenre) {
  // Only expand a leading numeral in Vietnamese song titles. Never rewrite artist names.
  return normalizeMatchText(
    genre === "vpop" ? title.replace(/^\d(?=\s)/, (n) => digits[Number(n)]) : title
  )
}

export function normalizeMatchText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export const NON_CANONICAL_VARIANT_TERMS = [
  "instrumental",
  "reverb",
  "acoustic",
  "mash up",
  "concert",
  "teaser",
  "trailer",
  "performance",
  "lofi",
  "lo fi",
  "parody",
  "tribute",
  "demo",
  "medley",
  "edit",
  "spedup",
  "remake",
  "rework",
  "flip",
  "cover",
  "karaoke",
  "live",
  "remix",
  "nonstop",
  "mashup",
  "sped up",
  "speed up",
  "slowed",
  "nightcore",
  "reaction",
]
