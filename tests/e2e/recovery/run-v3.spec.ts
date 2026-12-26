import { expect, test } from "@playwright/test"

test("@resilience final reveal survives Home and reload, including progress recovery", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Start Lyrics Quick Mix" }).click()
  await expect(page.getByPlaceholder(/Know the song/)).toBeVisible()
  const titles: string[] = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("songless_active_run_v3")!).tracks.map(
      (t: { name: string }) => t.name
    )
  )
  for (const [index, name] of titles.entries()) {
    await page.getByPlaceholder(/Know the song/).fill(name)
    await page.getByRole("button", { name: "SUBMIT GUESS" }).click()
    await expect(page.getByRole("heading", { name: /SOLVED/i })).toBeVisible()
    if (index < titles.length - 1) await page.getByRole("button", { name: "NEXT SONG" }).click()
  }
  await page.goto("/")
  await page.getByRole("button", { name: /continue run/i }).click()
  await page.getByRole("button", { name: "VIEW SUMMARY" }).click()
  await expect(page.getByText("Final Score")).toBeVisible()
  await page.reload()
  await expect(page.getByText("Final Score")).toBeVisible()
})

test("@resilience storage full keeps a playable tab and displays a warning", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError")
    }
  })
  await page.goto("/")
  await page.getByRole("button", { name: "Start Lyrics Quick Mix" }).click()
  await expect(page.getByText(/Browser storage unavailable/)).toBeVisible()
  await expect(page.getByPlaceholder(/Know the song/)).toBeVisible()
})

test("@resilience plays a real Web Audio buffer without loading the YouTube iframe", async ({
  page,
}) => {
  // 15 seconds of mono PCM with a standard WAV header, decoded by Chromium.
  const bytes = Buffer.alloc(44 + 8000 * 15 * 2)
  bytes.write("RIFF", 0)
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write("WAVEfmt ", 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(8000, 24)
  bytes.writeUInt32LE(16000, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write("data", 36)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  for (let i = 44; i < bytes.length; i += 2)
    bytes.writeInt16LE(Math.floor(400 * Math.sin(i / 6)), i)
  let fetches = 0
  await page.route("**/clips/**", async (route) => {
    fetches++
    await route.fulfill({ body: bytes, contentType: "audio/wav" })
  })
  await page.addInitScript(() => {
    localStorage.setItem(
      "songless_session_v2",
      JSON.stringify({
        kind: "playlist",
        playbackMode: "audio",
        id: "clip-test",
        runId: "run-clip",
      })
    )
    localStorage.setItem(
      "game_tracks",
      JSON.stringify([
        {
          source: "clip",
          uri: "clip:test",
          name: "Test",
          artists: "Artist",
          preview_url: "/clips/" + "a".repeat(64) + ".mp3",
        },
      ])
    )
  })
  await page.goto("/game")
  await page.getByTestId("audio-play-button").click()
  await expect(page.getByTestId("audio-playback-status")).toContainText("Clip finished")
  await page.getByTestId("audio-play-button").click()
  await expect(page.getByTestId("audio-playback-status")).toContainText("Playing clip")
  expect(fetches).toBe(1)
  await expect(page.getByTestId("youtube-player-host")).toHaveCount(0)
})

test("@playlist preview and cancelled replacement preserve the previous active run", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Start Lyrics Quick Mix" }).click()
  await expect(page.getByPlaceholder(/Know the song/)).toBeVisible()
  const before = await page.evaluate(() => localStorage.getItem("songless_active_run_v3"))
  expect(before).toBeTruthy()
  await page.route("**/api/youtube/playlist?*", (route) =>
    route.fulfill({
      json: [
        { source: "youtube", uri: "youtube:different", name: "Other song", artists: "Artist" },
      ],
    })
  )
  await page.goto("/playlist")
  await page
    .getByPlaceholder("https://www.youtube.com/playlist?list=...")
    .fill("PLintegration12345678")
  await page.getByTestId("load-playlist").click()
  await expect(page.getByTestId("playlist-loaded")).toBeVisible()
  await page.getByTestId("start-playlist-game").click()
  await expect(page.getByRole("alertdialog")).toBeVisible()
  await page.getByRole("button", { name: /Keep current run/i }).click()
  await expect(page).toHaveURL(/playlist$/)
  expect(await page.evaluate(() => localStorage.getItem("songless_active_run_v3"))).toBe(before)
})
