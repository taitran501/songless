import { test, expect } from "@playwright/test"
import catalog from "@/data/catalog/discovery.json"

test("lyrics discovery keeps one phrase on refresh, adds hints and gets new songs on replay", async ({
  page,
}) => {
  let batches = 0
  const line = "A silver train beside the river brings us home before the morning light"
  await page.route("**/api/discovery/lyrics", (route) => {
    const recent = route.request().postDataJSON().recent
    const batch = catalog.filter((s) => !recent.includes(s.song)).slice(0, 5)
    batches++
    return route.fulfill({ json: batch.map((s) => ({ ...s, snippet: line })) })
  })
  await page.goto("/")
  await page.getByRole("button", { name: /Discovery mix/ }).click()
  await page.getByRole("button", { name: /Lyrics discovery/ }).click()
  const clue = page.getByTestId("lyrics-clue")
  await expect(page.getByRole("heading", { name: "Lyrics discovery" })).toBeVisible()
  const first = await clue.innerText()
  expect(first.split(" ").length).toBeGreaterThanOrEqual(4)
  await page.reload()
  await expect(clue).toHaveText(first)
  const stages = new Set<string>()
  for (let i = 0; i < 6; i++) {
    stages.add(await page.getByTestId("lyrics-clue-panel").innerText())
    if (i < 5) await page.getByRole("button", { name: "Next clue" }).click()
  }
  expect(stages.size).toBe(6)
  await expect(page.getByTestId("final-clue-metadata")).toContainText(catalog[0].credits[0].name)
  for (let i = 0; i < 5; i++) {
    await page.getByRole("combobox").fill(catalog[i].title)
    await page.getByRole("button", { name: "Submit guess" }).click()
    await page.getByRole("button", { name: i === 4 ? "View summary" : "Next song" }).click()
  }
  await page.getByRole("button", { name: "Play another 5" }).click()
  await expect(page.getByText("Track 1 of 5")).toBeVisible()
  expect(batches).toBe(2)
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("songless_active_run_v3")!).tracks[0].name
    )
  ).toBe(catalog[5].title)
})

test("a failed lyric lookup preserves an existing game", async ({ page }) => {
  await page.route("**/api/discovery/lyrics", (route) => route.fulfill({ status: 503 }))
  await page.goto("/")
  await page.getByRole("button", { name: "Start Lyrics Quick Mix" }).click()
  await page.getByRole("button", { name: "Next clue" }).click()
  const clue = await page.getByTestId("lyrics-clue").innerText()
  await page.getByRole("button", { name: "Home" }).click()
  await page.getByRole("button", { name: /Discovery mix/ }).click()
  await page.getByRole("button", { name: /Lyrics discovery/ }).click()
  await page.getByRole("button", { name: "Discard and start" }).click()
  await expect(page.getByTestId("mode-selection-error")).toBeVisible()
  await page.getByRole("button", { name: /Continue run/ }).click()
  await expect(page.getByTestId("lyrics-clue")).toHaveText(clue)
})
