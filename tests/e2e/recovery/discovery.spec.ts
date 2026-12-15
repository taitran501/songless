import { expect, test } from "@playwright/test"

test("@discovery waits for media before timing a clip and can replace an unavailable song", async ({
  page,
}) => {
  await page.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `class Player{
 constructor(id,{events,videoId}) {
   window.readyVideo=videoId
   window.failTrack=()=>events.onError({target:this,data:101})
   setTimeout(()=>events.onReady({target:this}),0)
 }
 cueVideoById(){}
 seekTo(){}
 unMute(){}
 setVolume(){}
 stopVideo(){}
 destroy(){}
 playVideo(){this.requested=performance.now()}
 getPlayerState(){return performance.now()-this.requested>=800?1:3}
 pauseVideo(){if(this.requested)window.pausedAt=performance.now()-this.requested}
 }
 window.YT={Player}
 window.onYouTubeIframeAPIReady?.()`,
    })
  )
  await page.goto("/")
  await page.getByRole("button", { name: /Discovery mix/i }).click()
  await page.getByRole("button", { name: "Mix Rap" }).click()
  const readRun = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("songless_active_run_v3")!))
  await page.getByLabel("Play preview").click()
  await expect(page.getByLabel("Replay clip")).toBeVisible()
  const elapsed = await page.evaluate(() => Reflect.get(window, "pausedAt"))
  expect(elapsed).toBeGreaterThanOrEqual(1250)
  const before = await readRun()
  await page.getByPlaceholder(/Know the song/).fill(before.tracks[0].name)
  await page.getByRole("button", { name: "SUBMIT GUESS" }).click()
  await page.getByRole("button", { name: "NEXT SONG" }).click()
  await expect(page.getByLabel("Play preview")).toBeEnabled()
  await expect(page.getByText("Track 2 of 5")).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, "readyVideo")))
    .toBe(before.tracks[1].videoId)
  await page.evaluate(() => Reflect.get(window, "failTrack")())
  await expect(page.getByText(/Audio unavailable. Guess from the artist/)).toBeVisible()
  await expect(page.getByText(before.tracks[1].artists, { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "CHANGE SONG" }).click()
  await expect(page.getByLabel("Play preview")).toBeEnabled()
  await page.reload()
  await expect(page.getByText("Track 2 of 5")).toBeVisible()
  const after = await readRun()
  expect(after.state.score).toBe(100)
  expect(after.tracks[1].uri).not.toBe(before.tracks[1].uri)
  expect(after.tracks[0]).toEqual(before.tracks[0])
  expect(after.tracks.slice(2)).toEqual(before.tracks.slice(2))
})
