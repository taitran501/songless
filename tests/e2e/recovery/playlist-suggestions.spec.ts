import { expect, test, type Page } from "@playwright/test"

const playlistTracks = [
  { source: "youtube", uri: "youtube:playlist-one", videoId: "playlist-one", name: "Playlist One", artists: "Playlist Artist", duration_ms: 180000, albumImage: null, preview_url: null },
  { source: "youtube", uri: "youtube:playlist-two", videoId: "playlist-two", name: "Playlist Two", artists: "Playlist Artist", duration_ms: 180000, albumImage: null, preview_url: null },
]
const activePlaylistSession = { kind: "playlist", playbackMode: "audio", id: "playlist-fixture", runId: "playlist-fixture-run", playlistSource: "youtube" }

async function seedGame(page: Page) {
  await page.addInitScript(({ nextTracks, nextSession }) => {
    localStorage.setItem("game_tracks", JSON.stringify(nextTracks))
    localStorage.setItem("full_playlist_tracks", JSON.stringify(nextTracks))
    localStorage.setItem("songless_session_v2", JSON.stringify({ status: "active", startedAt: "2026-08-27T00:00:00.000Z", ...nextSession }))
  }, { nextTracks: playlistTracks, nextSession: activePlaylistSession })
}

async function seedCustomGame(page: Page, otherArtist=false) {
  const tracks = [
    {
      source: "youtube" as const,
      uri: "youtube:ambiguous-home",
      videoId: "ambiguous-home",
      name: "Home",
      artists: "Artist A",
      duration_ms: 180000,
      albumImage: null,
      preview_url: null,
    },
  ]
  if(otherArtist) tracks.push({...tracks[0],artists:"Artist B",uri:"youtube:other-home",videoId:"other-home"})
  const session = {
    ...activePlaylistSession,
    id: "ambiguous-home",
    runId: "ambiguous-home-run",
  }
  await page.addInitScript(({ nextTracks, nextSession }) => {
    localStorage.setItem("game_tracks", JSON.stringify(nextTracks))
    localStorage.setItem("full_playlist_tracks", JSON.stringify(nextTracks))
    localStorage.setItem(
      "songless_session_v2",
      JSON.stringify({ status: "active", startedAt: "2026-08-27T00:00:00.000Z", ...nextSession })
    )
  }, { nextTracks: tracks, nextSession: session })
}

test("@resilience prioritizes suggestions from the active playlist", async ({ page }) => {
  await seedGame(page)
  await page.route("**/api/youtube/suggestions**", (route) => route.fulfill({ json: [] }))
  await page.goto("/game")
  await expect(page.getByText("Track 1 of 2")).toBeVisible()

  const input = page.getByRole("combobox", { name: "Song title" })
  await input.fill("Playlist One")
  const first = page.getByRole("option").first()
  await expect(first).toContainText("Playlist One")
  await input.press("ArrowDown")
  await expect(first).toHaveAttribute("aria-selected", "true")
  await input.press("Enter")
  await expect(input).toHaveValue(/ - Playlist One$/)
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await input.press("Enter")
  await expect(page.getByRole("heading", { name: "Solved!" })).toBeVisible()
})

test("@resilience rejects a same-title suggestion from a different artist", async ({ page }) => {
  await seedCustomGame(page,true)
  await page.route("**/api/youtube/suggestions**", (route) => route.fulfill({ json: [] }))

  await page.goto("/game")
  await page.getByPlaceholder(/Know the song\?/).fill("Artist B Home")
  const wrongSuggestion = page
    .getByTestId("guess-action-panel")
    .locator("button")
    .filter({ hasText: "Home" })
  await expect(wrongSuggestion).toBeVisible()
  await wrongSuggestion.click()
  await page.getByRole("button", { name: "SUBMIT GUESS" }).click()

  await expect(page.getByRole("heading", { name: /SOLVED/i })).toHaveCount(0)
  await expect(page.getByText("2 / 6")).toBeVisible()
})

test("@resilience dedupes related suggestions and allows submit while the dropdown is open", async ({ page }) => {
  await seedCustomGame(page)
  await page.route("**/api/youtube/suggestions**", (route) =>
    route.fulfill({
      json: [
        { uri: "youtube:dup-home", name: "Home (Lyrics)", artists: "Artist A", albumImage: null },
        { uri: "youtube:homecoming", name: "Homecoming", artists: "Artist C", albumImage: null },
      ],
    })
  )

  await page.goto("/game")
  await page.getByPlaceholder(/Know the song\?/).fill("Home")
  await expect(page.getByTestId("guess-suggestion")).toHaveCount(2)
  await expect(page.getByTestId("guess-suggestion").first()).toContainText("Artist A")
  await expect(page.getByTestId("guess-suggestion").nth(1)).toContainText("Homecoming")

  await page.getByRole("button", { name: "SUBMIT GUESS" }).click()
  await expect(page.getByRole("heading", { name: /SOLVED/i })).toBeVisible()
})
