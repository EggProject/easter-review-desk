import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { expect, type Page } from "@playwright/test"

export async function ready(page: Page, language: Language, wide: boolean) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  await expect(page.getByRole("button", { name: translate("navigation.account.open"), exact: true })).toBeVisible()
  await expect(page.locator("#inbox-row-review-1")).toBeVisible()
  await expect(page.locator('[data-slot="sidebar-menu-button"]').first()).toBeVisible({ visible: wide })
  await expect(page.locator("svg image")).toHaveCount(wide ? 3 : 0)
}

export async function exercise(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  const help = button(translate("navigation.keys.title"))
  const dialog = page.getByRole("dialog")
  await help.click()
  await expect(dialog).toHaveAccessibleName(translate("navigation.keys.title"))
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await expect(help).toBeFocused()

  const account = button(translate("navigation.account.open"))
  await account.focus()
  await page.keyboard.press("Enter")
  await expect(dialog).toHaveAccessibleName(translate("navigation.account.title"))
  await dialog.getByRole("button", { name: translate("ui.close"), exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(account).toBeFocused()

  const query = page.getByRole("combobox").and(page.locator("input"))
  await page.keyboard.press("Control+Alt+k")
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press("Control+k")
  await expect(dialog).toHaveAccessibleName(translate("navigation.search"))
  await expect(query).toBeFocused()
  await query.fill("summary")
  await expect(dialog.getByText(/D-0001/)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(query).toHaveValue("summary")
  await expect(query).toBeFocused()
  await page.mouse.click(4, 4)
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press("Meta+k")
  await expect(query).toHaveValue("")
  await page.keyboard.press("Control+k")
  await expect(dialog).toHaveCount(0)
  await button(translate("navigation.decisions")).click()
  await expect(page.getByRole("table")).toBeVisible()
  await button(translate("navigation.submissions")).click()
  await expect(page.getByRole("heading", { name: translate("navigation.submissions"), exact: true })).toBeVisible()
  await button(translate("navigation.inbox")).click()
  await expect(page.locator("#inbox-row-review-1")).toBeVisible()
}
