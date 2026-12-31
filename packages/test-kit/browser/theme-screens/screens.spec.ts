import { expect, test as base } from "@playwright/test"
import { themeConfig } from "@easter-review-desk/theme/config"
import { seedDesk } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/decisions"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { themeControl } from "@easter-review-desk/browser-harness/browser/preferences"
import { decisions, search } from "../../goldens/review-flows/shell-navigation/shell.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { languageControl } from "../auth-flows/language.ts"
import { ready } from "../review-flows/shell-navigation/scene.ts"
import { checkScreen, screenPairs, prepare, screenLaunch, settings } from "./config.ts"
import { leaveDraft, refuseDecision } from "./scenes/shell.ts"

const test = seededTest(seedDesk, queue.clock, base)
test.describe.configure({ mode: "parallel" })
test.use({ launchOptions: screenLaunch })

for (const pair of screenPairs) {
  test.describe(pair.folder, () => {
    test.beforeEach(async ({ page, deskUrl }) => {
      await prepare(page, pair)
      await page.clock.setFixedTime(new Date(queue.clock))
      await page.goto(deskUrl)
      await ready(page)
    })

    test("the language selector shows the active language and both endonyms", async ({ page }) => {
      const control = languageControl(page, "hu")
      await expect(control).toHaveText("Magyar")
      await expect(control).toHaveAttribute("aria-expanded", "false")
      await checkScreen(page, pair, "nyelvvalaszto-zarva")
      await control.click()
      await expect(page.getByRole("option")).toHaveText(["Magyar", "English"])
      await expect(page.getByRole("option", { selected: true })).toHaveText("Magyar")
      await checkScreen(page, pair, "nyelvvalaszto-nyitva")
    })

    test("the open theme selector includes the active theme", async ({ page }) => {
      await themeControl(page).click()
      const options = themeConfig.themes.map(({ label }) => label)
      if (pair.theme === settings.probe.id) options.push(pair.theme)
      await expect(page.getByRole("option")).toHaveText(options)
      const selected = themeConfig.themes.find(({ id }) => id === pair.theme)?.label ?? pair.theme
      await expect(page.getByRole("option", { selected: true })).toHaveText(selected)
      await checkScreen(page, pair, "temavalaszto")
    })

    test("waiting reviews and keyboard shortcuts", async ({ page }) => {
      await checkScreen(page, pair, "varakozok")
      await page.getByRole("button", { name: "Billentyűk" }).click()
      await expect(page.getByRole("dialog", { name: "Billentyűk" })).toBeVisible()
      await checkScreen(page, pair, "billentyusugo")
    })

    test("decisions and the latest decision", async ({ page }) => {
      await page.getByRole("button", { name: "Döntések", exact: true }).click()
      const rows = page.locator('section[aria-label="Döntések"] tbody tr')
      await expect(rows).toHaveCount(decisions.order.length)
      await checkScreen(page, pair, "dontesek")
      await rows.first().click()
      const detail = page.getByRole("dialog", { name: "Döntés részletei" })
      await expect(detail.getByRole("heading", { name: decisions.detail.title })).toBeVisible()
      await expect(detail.locator("img")).toBeVisible()
      await checkScreen(page, pair, "dontes-reszlet")
    })

    test("empty command palette and results in both groups", async ({ page }) => {
      await page.keyboard.press("Control+k")
      const palette = page.getByRole("dialog", { name: "Keresés" })
      const query = palette.getByPlaceholder("Keresés...")
      await expect(query).toBeFocused()
      await expect(query).toHaveValue("")
      await checkScreen(page, pair, "parancspaletta")
      await query.fill(search.query)
      await expect(palette.locator('[data-slot="command-group"]')).toHaveCount(search.groups.length)
      await expect(palette.locator('[data-slot="command-item"]')).toHaveText(search.groups.flatMap(({ items }) => items))
      await checkScreen(page, pair, "kereso")
    })

    test("leaving an unfinished mark", async ({ page }) => {
      await leaveDraft(page)
      await checkScreen(page, pair, "elhagyas")
    })

    test("rejected decision notification", async ({ page }) => {
      await refuseDecision(page)
      await checkScreen(page, pair, "hibaertesites")
    })
  })
}
