import { expect, test } from "@playwright/test"

test("theme defaults to dark and persists across routes and reloads", async ({ page }) => {
  await page.goto("/")
  const root = page.locator("html")
  await expect(root).toHaveCSS("color-scheme", "dark")
  await page.getByRole("button", { name: "Switch to light mode" }).click()
  await expect(root).toHaveCSS("color-scheme", "light")
  await page.getByRole("button", { name: /Your playlist/ }).click()
  await expect(page.getByLabel("Playlist link or ID")).toBeVisible()
  await page.reload()
  await expect(root).toHaveCSS("color-scheme", "light")
  await page.getByRole("button", { name: "Switch to dark mode" }).click()
  await expect(root).toHaveCSS("color-scheme", "dark")
  await page.goto("/credits")
  await expect(root).toHaveCSS("color-scheme", "dark")
})

test("desktop shows progress without spoilers and shortcuts respect typing", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Daily stats" })).toBeVisible()
  await page.getByRole("button", { name: "Start Lyrics Quick Mix" }).click()
  const panel = page.getByRole("complementary", { name: "Run progress" })
  const input = page.getByRole("combobox")
  await expect(panel).toBeVisible()
  await expect(panel.getByText("Upcoming")).toHaveCount(4)
  expect((await panel.boundingBox())!.x).toBeGreaterThan(
    (await input.boundingBox())!.x + (await input.boundingBox())!.width
  )
  const names = await page.evaluate((): string[] =>
    JSON.parse(localStorage.getItem("songless_active_run_v3")!).tracks.map(
      (track: { name: string }) => track.name
    )
  )
  for (const name of names) await expect(panel).not.toContainText(name)
  await page.keyboard.press("/")
  await expect(input).toBeFocused()
  await page.keyboard.type("a / b")
  await expect(input).toHaveValue("a / b")
  await input.fill(names[0])
  await input.press("Enter")
  await page.getByRole("button", { name: "Next song" }).click()
  await expect(panel).toContainText(names[0])
  await expect(panel).toContainText("1 solved")
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(panel).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await expect(input).toBeVisible()
})
