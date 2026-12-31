import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Page } from "@playwright/test"
import en from "@easter-review-desk/translation-catalogues/locales/en/common.json" with { type: "json" }
import hu from "@easter-review-desk/translation-catalogues/locales/hu/common.json" with { type: "json" }
import { seedDesk } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/decisions"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { decisions, leave, search } from "../../goldens/review-flows/shell-navigation/shell.ts"
import { catalogues } from "../app-routes/decision-language.ts"
import { expectLanguage, languageControl, themeChoice } from "../auth-flows/language.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { startDraft } from "../review-flows/shell-navigation/review.ts"
import { activeLanguage, checkScreen, modes } from "./check.ts"
import { fixtureTexts } from "./config.ts"
import { initial, prepareWeb, switchWeb } from "./web.ts"

const content = fixtureTexts("fixtures/prototype/snapshot.json", "goldens/review-flows/shell-navigation/shell.ts")
const test = seededTest(seedDesk, queue.clock)
test.describe.configure({ mode: "parallel" })

async function openItem(page: Page) {
  await page.locator('[id^="inbox-row-"]', { has: page.getByText(leave.review, { exact: true }) }).click()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(leave.review)
}

async function refused(page: Page, language: Language) {
  const toast = page.locator('[data-slot="toast"]')
  await expect(toast.locator('[data-slot="toast-description"]')).toHaveText(
    (language === "hu" ? hu : en).server.refused.status,
  )
  await expect(toast).toBeInViewport({ ratio: 1 })
}

for (const mode of modes) {
  const before = initial(mode)
  const after = activeLanguage(mode)
  const { navigation, decision } = catalogues[before]
  test.describe(mode, () => {
    test.beforeEach(async ({ page, deskUrl }) => {
      await prepareWeb(page, deskUrl, mode, queue.clock)
      await page.goto(deskUrl)
      await expectLanguage(page, before)
      await expect(page.locator('[id^="inbox-row-"][aria-current="true"]')).toHaveCount(1)
    })

    for (const name of ["nyelvvalaszto-zarva", "nyelvvalaszto-nyitva", "temavalaszto", "varakozok", "billentyusugo"]) {
      test(name, async ({ page, deskUrl }) => {
        if (name === "nyelvvalaszto-nyitva") await languageControl(page, before).click()
        if (name === "temavalaszto") await themeChoice(page, before).click()
        if (name === "billentyusugo") await page.getByRole("button", { name: navigation.keys.title }).click()
        await switchWeb(page, deskUrl, mode)
        if (name === "nyelvvalaszto-nyitva") await expect(page.getByRole("option")).toHaveText(["Magyar", "English"])
        if (name === "temavalaszto") await expect(page.getByRole("option")).toHaveCount(2)
        if (name === "billentyusugo") {
          await expect(page.getByRole("dialog", { name: catalogues[after].navigation.keys.title })).toBeVisible()
        }
        await checkScreen(page, name, mode, content)
      })
    }

    for (const name of ["dontesek", "dontes-reszlet"]) {
      test(name, async ({ page, deskUrl }) => {
        await page.getByRole("button", { name: navigation.decisions, exact: true }).click()
        const rows = page.locator("tbody tr")
        await expect(rows).toHaveCount(decisions.order.length)
        if (name === "dontes-reszlet") {
          await rows.first().click()
          await expect(page.getByRole("dialog").getByRole("heading", { name: decisions.detail.title })).toBeVisible()
        }
        await switchWeb(page, deskUrl, mode)
        await checkScreen(page, name, mode, content)
      })
    }

    for (const name of ["parancspaletta", "kereso"]) {
      test(name, async ({ page, deskUrl }) => {
        await page.keyboard.press("Control+k")
        const field = page.getByPlaceholder(navigation.palette.placeholder, { exact: true })
        await expect(field).toBeFocused()
        if (name === "kereso") {
          await field.fill(search.query)
          await expect(page.locator('[data-slot="command-group"]')).toHaveCount(search.groups.length)
        }
        await switchWeb(page, deskUrl, mode)
        if (name === "kereso") {
          const label = catalogues[after].decision.noOption
          await expect(page.getByRole("option").filter({ hasText: label })).toHaveCount(1)
        }
        await checkScreen(page, name, mode, content)
      })
    }

    test("elhagyas", async ({ page, deskUrl }) => {
      await openItem(page)
      await startDraft(page, leave.note, before)
      await page.getByRole("button", { name: navigation.decisions, exact: true }).click()
      await expect(page.getByRole("alertdialog")).toBeVisible()
      await switchWeb(page, deskUrl, mode)
      await expect(page.getByRole("alertdialog")).toHaveAccessibleName(catalogues[after].leave.title)
      await checkScreen(page, "elhagyas", mode, content)
    })

    test("hibaertesites", async ({ page, deskUrl }) => {
      await openItem(page)
      await page.route("**/api/reviews/*/decisions", route =>
        route.fulfill({ status: 409, json: { _tag: "Refused", reason: "status" } }))
      await page.getByRole("radio", { name: leave.option }).click()
      await page.getByRole("button", { name: decision.accept, exact: true }).click()
      await refused(page, before)
      await page.locator('[data-slot="toast"]').hover()
      await switchWeb(page, deskUrl, mode)
      await refused(page, after)
      await checkScreen(page, "hibaertesites", mode, content)
    })
  })
}
