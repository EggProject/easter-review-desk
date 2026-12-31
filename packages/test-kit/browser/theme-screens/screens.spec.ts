import { expect, test as base } from "@playwright/test"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { seedDesk } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/decisions"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { expectNoThemeSelector } from "@easter-review-desk/browser-harness/browser/preferences"
import { decisions, search } from "../../goldens/review-flows/shell-navigation/shell.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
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

    test("only the language and mode are available to keyboard and screen reader users", async ({ page }) => {
      await expectNoThemeSelector(page)
    })

    if (pair.theme === settings.probe.id) {
      test("an internal theme change updates the live controls in both directions", async ({ page, deskUrl }) => {
        const other = await page.context().newPage()
        await withRelease(async () => {
          await other.goto(new URL("/login", deskUrl).href)
          const control = languageControl(page, "hu")
          const colors = () => control.evaluate(async element => {
            await Promise.all(element.getAnimations().map(animation => animation.finished))
            const { backgroundColor, borderColor, color } = getComputedStyle(element)
            return { backgroundColor, borderColor, color }
          })
          const change = async (id: string) => {
            await other.evaluate(({ key, id }) => { localStorage.setItem(key, id) }, { key: themeConfig.storageKey, id })
            await expect(page.locator("html")).toHaveAttribute("data-theme", id)
            await expect(page.locator("html")).toHaveAttribute("data-mode", pair.mode)
            return colors()
          }
          const probe = await colors()
          const released = await change(themeConfig.default)
          expect(released.color).not.toBe(probe.color)
          expect(released.borderColor).not.toBe(probe.borderColor)
          expect(await change(settings.probe.id)).toEqual(probe)
          await expectNoThemeSelector(page)
        }, () => other.close())
      })
    }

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
