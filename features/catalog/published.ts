import manifest from "@/data/catalog/published.json"
import { validateCatalog } from "./manifest"

export const published = validateCatalog(manifest.tracks)
export const usePublished = process.env.NEXT_PUBLIC_APPROVED_CATALOG === "1"
export const catalogVersion = usePublished ? manifest.version : "curated-40-v1"
