import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect } from "@playwright/test"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { expectLanguage, saveLanguage } from "../auth-flows/language.ts"
import { uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { prepareDecision } from "./decision-cases.ts"
import { expectedDecision } from "./decision-language.ts"
import { checkDetails, checkLog, checkPalette } from "./decision-views.ts"
import { textItem } from "./fixtures.ts"
import { deskTest } from "./harness.ts"
import { openDeskPage, saveDecisionThroughPanel } from "./reads.ts"

const test = deskTest()

test("acceptance without options shows a translated choice in the receipt and panel", async ({ page, deskUrl }) => {
  const item = textItem({ title: "Admin", question: "Módosítsuk?" })
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files)
  const url = `${deskUrl}/?review=${encodeURIComponent(reviewId)}`
  await openDeskPage(page, url)
  await expectLanguage(page, "hu")
  const other = await page.context().newPage()
  await withRelease(async () => {
    const decision = await saveDecisionThroughPanel(page, { button: "Elfogadom", note: "" })
    expect(decision).toMatchObject({ reviewId, outcome: "accepted", optionLabel: "" })
    const receipt = page.locator('[data-slot="toast-description"]')
    await expect(receipt).toHaveText(`${decision.id} · Egyik sem`)
    await receipt.hover()
    await openDeskPage(other, url)
    await expectLanguage(other, "hu")
    const panel = other.getByRole("tabpanel").getByRole("alert")
    await expect(panel.getByText("Egyik sem", { exact: true })).toBeVisible()
    await saveLanguage(other, "en")
    await expect(receipt).toHaveText(`${decision.id} · None of these`)
    await expect(panel.getByText("None of these", { exact: true })).toBeVisible()
  }, () => other.close())
})

for (const { id: theme } of themeConfig.themes) {
  for (const language of Language.literals) {
    for (const scenario of ["rejected", "chosen", 0, 1, 2] as const) {
      const description = typeof scenario === "number" ? `batch with ${String(scenario)} changes` : scenario
      test(`${theme}, ${language}: ${description} follows the language without reloading`, async ({ page, deskUrl, request }) => {
        const preferences = await request.patch(deskUrl + preferencesPath, { data: { theme, language } })
        expect(preferences.status()).toBe(200)
        expect(await preferences.json()).toStrictEqual({ theme, language, mode: null })
        const item = await prepareDecision(request, deskUrl, scenario)
        // The second tab can change the language while the first has an open dialog.
        const settings = await page.context().newPage()
        await withRelease(async () => {
          await openDeskPage(settings, deskUrl)
          await expectLanguage(settings, language)
          await openDeskPage(page, `${deskUrl}/?review=${encodeURIComponent(item.reviewId)}`)
          await expectLanguage(page, language)
          const root = page.locator("html")
          await expect(root).toHaveAttribute("data-theme", theme)
          const loads: string[] = []
          page.on("load", () => { loads.push(page.url()) })
          const change = async (target: Language) => {
            await saveLanguage(settings, target)
            await expect(root).toHaveAttribute("lang", target)
            await expect(root).toHaveAttribute("data-theme", theme)
          }
          const decision = await item.save(page, language)
          const alternate = language === "hu" ? "en" : "hu"
          const receipt = page.locator('[data-slot="toast-description"]').filter({ hasText: decision.id })
          await expect(receipt).toHaveText(`${decision.id} · ${expectedDecision(decision, language).label}`)
          await receipt.hover()
          await change(alternate)
          await expect(receipt).toHaveText(`${decision.id} · ${expectedDecision(decision, alternate).label}`)
          await checkPalette(page, decision, alternate, language, change)
          await checkLog(page, decision, language, alternate, change)
          await checkDetails(page, decision, alternate, language, change)
          expect(loads).toEqual([])
        }, () => settings.close())
      })
    }
  }
}
