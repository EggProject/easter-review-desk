import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { expect, type Page } from "@playwright/test"

export async function ready(page: Page, language: Language, wide: boolean) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  await expect(page.getByRole("searchbox", { name: translate("navigation.list.search") })).toBeVisible()
  await expect(page.locator('[id^="inbox-row-"]')).toHaveCount(2)
  await expect(page.getByRole("separator", { name: translate("inbox.resize") })).toHaveCount(wide ? 1 : 0)
}

export async function exercise(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const search = page.getByRole("searchbox", { name: translate("navigation.list.search") })
  const rows = page.locator('[id^="inbox-row-"]')
  const first = page.locator("#inbox-row-review-1")
  const second = page.locator("#inbox-row-review-2")
  await first.focus()
  await page.keyboard.press("ArrowDown")
  await expect(second).toBeFocused()
  await expect(second).toHaveAttribute("aria-current", "true")
  await page.keyboard.press("ArrowUp")
  await expect(first).toHaveAttribute("aria-current", "true")
  await search.fill("Card layout")
  await expect(rows).toHaveCount(1)
  await expect(second).toBeVisible()
  await search.fill("unknown review")
  await expect(rows).toHaveCount(0)
  await search.clear()
  const scope = page.getByRole("group", { name: translate("navigation.list.waitingFor") })
  await scope.getByRole("button", { name: translate("navigation.status.agent"), exact: true }).click()
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText("Shipping method")
  await scope.getByRole("button", { name: translate("navigation.all"), exact: true }).click()
  await expect(rows).toHaveCount(3)
  const sort = page.getByRole("group", { name: translate("navigation.list.sort") })
  const newest = sort.getByRole("button", { name: translate("navigation.list.newest"), exact: true })
  await newest.click()
  await expect(newest).toHaveAttribute("aria-pressed", "true")
}
