import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  captureProductEvent,
  sanitizeProductEvent,
} from "@/lib/analytics"

describe("privacy-safe product analytics", () => {
  it("is a no-op without an initialized provider", () => {
    assert.equal(
      captureProductEvent({
        name: "home_viewed",
      }),
      false
    )
  })

  it("captures only allow-listed non-sensitive properties", () => {
    const captured: Array<{ name: string; properties?: Record<string, unknown> }> = []
    const unsafeEvent = {
      name: "guess_submitted",
      properties: {
        kind: "lyrics",
        playbackMode: "lyrics",
        trackNumber: 1,
        stage: 2,
        correct: false,
        title: "Secret Song",
        artist: "Secret Artist",
        guess: "raw user input",
        playlistId: "private-id",
      },
    } as const

    const sanitized = sanitizeProductEvent(unsafeEvent as never)
    captureProductEvent(unsafeEvent as never, {
      capture(name, properties) {
        captured.push({ name, properties })
      },
    })

    assert.deepEqual(sanitized.properties, {
      kind: "lyrics",
      playbackMode: "lyrics",
      trackNumber: 1,
      stage: 2,
      correct: false,
    })
    assert.deepEqual(captured, [{ name: "guess_submitted", properties: sanitized.properties }])
  })

  it("swallows provider errors", () => {
    assert.equal(
      captureProductEvent(
        { name: "home_viewed" },
        {
          capture() {
            throw new Error("offline")
          },
        }
      ),
      false
    )
  })

  it("records retry outcome without song metadata", () => {
    const sanitized = sanitizeProductEvent({
      name: "audio_retry",
      properties: {
        kind: "playlist",
        playbackMode: "audio",
        trackNumber: 2,
        success: true,
        outcome: "succeeded",
        title: "Secret Song",
        artist: "Secret Artist",
      },
    } as never)

    assert.deepEqual(sanitized.properties, {
      kind: "playlist",
      playbackMode: "audio",
      trackNumber: 2,
      success: true,
      outcome: "succeeded",
    })
  })

  it("keeps calibration events opaque", () => {
    const sanitized = sanitizeProductEvent({
      name: "track_calibration_attempt",
      properties: {
        difficultyKey: "difficulty:deadbeef",
        mode: "audio",
        attempt: 3,
        stage: 3,
        result: "solved",
        title: "Secret Song",
        artist: "Secret Artist",
        url: "https://youtube.com/watch?v=secret",
      },
    } as never)

    assert.deepEqual(sanitized.properties, {
      difficultyKey: "difficulty:deadbeef",
      mode: "audio",
      attempt: 3,
      stage: 3,
      result: "solved",
    })
  })
})
