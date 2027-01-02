import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { expect, type Page } from "@playwright/test"

export async function ready(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  await expect(page.getByRole("searchbox", { name: translate("navigation.decision.search") })).toBeVisible()
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(3)
}

export async function exercise(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const search = page.getByRole("searchbox", { name: translate("navigation.decision.search") })
  const rows = page.getByRole("table").getByRole("row")
  const details = page.getByRole("button", { name: translate("navigation.decision.details", { id: "D-0001" }) })
  const sheet = page.getByRole("dialog", { name: translate("navigation.decision.title") })
  await search.fill("summary")
  await expect(rows).toHaveCount(2)
  await expect(details).toBeVisible()
  await search.clear()
  await expect(rows).toHaveCount(3)
  const outcome = page.getByRole("group", { name: translate("navigation.decision.outcome") })
  await outcome.getByRole("button", { name: translate("navigation.decision.rejected"), exact: true }).click()
  await expect(page.getByText(translate("navigation.decision.empty"), { exact: true })).toBeVisible()
  await outcome.getByRole("button", { name: translate("navigation.all"), exact: true }).click()
  await expect(rows).toHaveCount(3)
  for (const action of ["close", "backdrop", "escape"]) {
    await details.click()
    await expect(sheet).toBeVisible()
    await expect(sheet.getByText("Keep the summary visible", { exact: true })).toBeVisible()
    if (action === "close") await sheet.getByRole("button", { name: translate("navigation.close"), exact: true }).click()
    else if (action === "backdrop") await page.mouse.click(4, 4)
    else await page.keyboard.press("Escape")
    await expect(sheet).toHaveCount(0)
    await expect(details).toBeFocused()
  }
}
