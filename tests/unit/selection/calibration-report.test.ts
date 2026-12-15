import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { describe, it } from "node:test"
import { getOpaqueDifficultyKey } from "@/lib/track-difficulty"

describe("difficulty calibration report", () => {
  it("keeps the report opaque and writes a manifest only when explicitly requested", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "songless-calibration-"))
    const eventsPath = path.join(tempDir, "events.json")
    const manifestPath = path.join(tempDir, "manifest.json")
    const difficultyKey = getOpaqueDifficultyKey({
      challengeId: "vpop-nang-tho",
      uri: "youtube:0SJAzTGh1SE",
      videoId: "0SJAzTGh1SE",
    })
    const events = [
      ...Array.from({ length: 9 }, () => ({ difficultyKey, mode: "audio", attempt: 1, stage: 1, result: "solved" })),
      ...Array.from({ length: 12 }, () => ({ difficultyKey, mode: "audio", attempt: 3, stage: 3, result: "solved" })),
      ...Array.from({ length: 3 }, () => ({ difficultyKey, mode: "audio", attempt: 5, stage: 5, result: "solved" })),
      ...Array.from({ length: 6 }, () => ({ difficultyKey, mode: "audio", attempt: 6, stage: 6, result: "failed" })),
    ]

    try {
      fs.writeFileSync(eventsPath, JSON.stringify(events), "utf8")
      const result = spawnSync(
        process.execPath,
        ["--import", "tsx", "scripts/calibrate-difficulty.ts"],
        {
          cwd: process.cwd(),
          env: {
            ...process.env,
            TRACK_CALIBRATION_EVENTS_FILE: eventsPath,
            TRACK_CALIBRATION_MANIFEST_OUTPUT_FILE: manifestPath,
            TRACK_CALIBRATION_CALIBRATED_AT: "2026-09-01T00:00:00.000Z",
          },
          encoding: "utf8",
        }
      )

      assert.equal(result.status, 0, result.stderr)
      const output = JSON.parse(result.stdout) as {
        report: Array<Record<string, unknown>>
        publishableUpdates: Array<Record<string, unknown>>
      }
      assert.equal(output.report.length, 1)
      assert.equal(output.publishableUpdates.length, 1)
      assert.equal(output.publishableUpdates[0].recommendation, "medium")
      assert.doesNotMatch(result.stdout, /Nang Tho|Hoang Dung|youtube:/i)

      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Record<string, {
        audioBand: string
        calibrationStatus: string
        observations: number
      }>
      assert.equal(manifest["vpop-nang-tho"].audioBand, "medium")
      assert.equal(manifest["vpop-nang-tho"].calibrationStatus, "empirical")
      assert.equal(manifest["vpop-nang-tho"].observations, 30)
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
