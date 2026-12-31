import { expect } from "@playwright/test"
import { test, pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { createReader } from "../../../../scripts/browser/accounts.mts"
import { signIn } from "@easter-review-desk/browser-harness/browser/login"
import { config } from "@easter-review-desk/browser-harness/config"
import { extension } from "../live-page-marks/config.ts"
import { launchDockedWindow } from "../live-page-submit/docked-window.ts"
import { configureDesk } from "../live-page-submit/harness.ts"
import { startProductionDesk } from "../live-page-submit/service.ts"

const { viewport, deviceScaleFactor: scale } = config.browser

test("authentication and the extension keeps the key across Chrome restarts", async ({ page }, info) => {
  const desk = await startProductionDesk()
  try {
    const user = createReader(desk.store, desk.url)
    await page.goto(desk.url)
    await page.locator("form").waitFor()
    await page.getByLabel("E-mail-cím").fill(user.email)
    await page.getByLabel("Jelszó").fill(crypto.randomUUID())
    await page.getByRole("button", { name: "Belépés" }).click()
    await expect(page.getByRole("alert")).toHaveText("Hibás e-mail-cím vagy jelszó.")
    await signIn(page, user)
    await page.getByRole("button", { name: "Fiók" }).click()
    await expect(page.getByRole("button", { name: "Kulcs létrehozása" })).toBeEnabled()
    await page.getByRole("dialog").waitFor()
    await page.getByLabel("Kulcs neve").fill("Chrome")
    await page.getByRole("button", { name: "Kulcs létrehozása" }).click()
    const key = await page.getByLabel("Új API-kulcs").inputValue()
    expect(key.length).toBeGreaterThan(0)
    const launch = () => launchDockedWindow(info.outputPath("."), extension, viewport.width, viewport.height, scale)
    const first = await launch()
    try {
      await pinChrome(first)
      const options = await first.context.newPage()
      await options.goto(`chrome-extension://${first.extensionId}/options.html`)
      await options.locator("form").waitFor()
      await configureDesk(first.context, first.extensionId, desk.url, key)
    } finally {
      await first.close()
    }
    const second = await launch()
    try {
      await pinChrome(second)
      const options = await second.context.newPage()
      await options.goto(`chrome-extension://${second.extensionId}/options.html`)
      await expect(options.getByLabel("API-kulcs")).toHaveValue(key)
    } finally {
      await second.close()
    }
    await page.getByRole("button", { name: "Visszavonás" }).click()
    await expect(page.getByText("Chrome", { exact: true })).toHaveCount(0)
    await page.getByRole("button", { name: "Kijelentkezés" }).click()
    await expect(page.getByLabel("Jelszó")).toBeVisible()
  } finally {
    await desk.stop()
  }
})
