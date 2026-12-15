import {
  assertDailyTracks,
  createDailySnapshot,
  type DailySnapshot,
  type DailySnapshotStore,
} from "@/lib/daily-snapshot"
import {
  DailySnapshotStoreUnavailableError,
  getDailySnapshotStore,
} from "@/lib/daily-snapshot-redis"
import { getUtcDateKey, selectDailyTracks } from "@/lib/curated-tracks"
import type { GameTrack } from "@/lib/tracks"
import { recordDailyMetric } from "@/lib/daily-observability"
import { isValidDateKey } from "@/lib/date-key"

const DAILY_LOCK_TTL_SECONDS = 60
const SNAPSHOT_WAIT_DELAYS_MS = [100, 250, 500, 750]

export type DailyTrackGenerator = (
  dateKey: string,
  store?: DailySnapshotStore
) => Promise<GameTrack[]>

export class DailySnapshotUnavailableError extends Error {
  constructor(message = "Today's Daily challenge is temporarily unavailable.") {
    super(message)
    this.name = "DailySnapshotUnavailableError"
  }
}

export async function generateLiveDailyTracks(
  dateKey: string,
  store?: DailySnapshotStore
): Promise<GameTrack[]> {
  const history = store
    ? await Promise.all(
        Array.from({ length: 7 }, async (_, i) => {
          const day = new Date(Date.parse(dateKey + "T00:00:00Z") - (i + 1) * 86400000)
          const previous = await store.get(getUtcDateKey(day))
          return previous?.tracks ?? []
        })
      )
    : []
  const tracks = selectDailyTracks(dateKey, undefined, history)
  assertDailyTracks(tracks)
  return tracks
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function assertSnapshotDate(snapshot: DailySnapshot, dateKey: string) {
  if (snapshot.dateKey !== dateKey) {
    throw new DailySnapshotUnavailableError(
      "Daily snapshot date does not match the requested date."
    )
  }
  return snapshot
}

async function waitForPublishedSnapshot(dateKey: string, store: DailySnapshotStore) {
  for (const delay of SNAPSHOT_WAIT_DELAYS_MS) {
    await wait(delay)
    const snapshot = await store.get(dateKey)
    if (snapshot) return snapshot
  }
  return null
}

export async function publishDailySnapshot(
  dateKey: string,
  store: DailySnapshotStore = getDailySnapshotStore(),
  generate: DailyTrackGenerator = generateLiveDailyTracks
) {
  if (!isValidDateKey(dateKey)) {
    throw new DailySnapshotUnavailableError("Daily snapshot date is invalid.")
  }
  const startedAt = Date.now()
  const existing = await store.get(dateKey)
  if (existing) {
    assertSnapshotDate(existing, dateKey)
    recordDailyMetric("snapshot_hit", { dateKey })
    return { snapshot: existing, created: false }
  }

  const lockToken = await store.acquireLock(dateKey, DAILY_LOCK_TTL_SECONDS)
  if (!lockToken) {
    const published = await waitForPublishedSnapshot(dateKey, store)
    if (published) return { snapshot: assertSnapshotDate(published, dateKey), created: false }
    throw new DailySnapshotUnavailableError("Daily generation is already in progress.")
  }

  try {
    const alreadyPublished = await store.get(dateKey)
    if (alreadyPublished) {
      assertSnapshotDate(alreadyPublished, dateKey)
      recordDailyMetric("snapshot_hit_after_lock", { dateKey })
      return { snapshot: alreadyPublished, created: false }
    }

    const tracks = await generate(dateKey, store)
    const snapshot = createDailySnapshot({
      dateKey,
      tracks,
      source: "curated",
    })
    const created = await store.putIfAbsent(snapshot)
    if (created) {
      recordDailyMetric("snapshot_published", {
        dateKey,
        durationMs: Date.now() - startedAt,
        trackCount: snapshot.tracks.length,
      })
      return { snapshot, created: true }
    }

    const winner = await store.get(dateKey)
    if (winner) {
      assertSnapshotDate(winner, dateKey)
      recordDailyMetric("snapshot_race_lost", { dateKey })
      return { snapshot: winner, created: false }
    }
    throw new DailySnapshotUnavailableError("Daily snapshot was not published.")
  } catch (error) {
    if (error instanceof DailySnapshotUnavailableError) throw error
    if (error instanceof DailySnapshotStoreUnavailableError) throw error
    throw new DailySnapshotUnavailableError(
      error instanceof Error ? error.message : "Daily generation failed."
    )
  } finally {
    try {
      await store.releaseLock(dateKey, lockToken)
    } catch (error) {
      console.warn("[Daily] Could not release generation lock:", error)
    }
  }
}

export async function getOrGenerateDailySnapshot(
  dateKey = getUtcDateKey(),
  store: DailySnapshotStore = getDailySnapshotStore(),
  generate: DailyTrackGenerator = generateLiveDailyTracks
) {
  try {
    if (!isValidDateKey(dateKey)) {
      throw new DailySnapshotUnavailableError("Daily snapshot date is invalid.")
    }
    const existing = await store.get(dateKey)
    if (existing) {
      const snapshot = assertSnapshotDate(existing, dateKey)
      recordDailyMetric("snapshot_hit", { dateKey })
      return snapshot
    }
    recordDailyMetric("snapshot_miss", { dateKey })
    return (await publishDailySnapshot(dateKey, store, generate)).snapshot
  } catch (error) {
    if (
      error instanceof DailySnapshotUnavailableError ||
      error instanceof DailySnapshotStoreUnavailableError
    ) {
      throw error
    }
    throw new DailySnapshotUnavailableError(
      error instanceof Error ? error.message : "Daily snapshot is unavailable."
    )
  }
}
