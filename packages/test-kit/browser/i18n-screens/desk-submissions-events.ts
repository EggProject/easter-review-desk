import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { expect, type Page } from "@playwright/test"

export async function ready(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  await expect(page.getByRole("heading", { name: translate("navigation.submissions"), exact: true })).toBeVisible()
  await expect(page.locator('[data-slot="card"]')).toHaveCount(2)
}

export async function exercise(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const assign = page.getByRole("button", {
    name: translate("navigation.submission.assignPage", { pageTitle: "Shopping cart" }),
  })
  const dialog = page.getByRole("dialog", { name: translate("navigation.submission.title") })
  const save = dialog.getByRole("button", { name: translate("navigation.submission.assign"), exact: true })
  for (const action of ["cancel", "backdrop", "escape"]) {
    await assign.click()
    await expect(save).toBeDisabled()
    if (action === "cancel") await dialog.getByRole("button", { name: translate("navigation.submission.cancel") }).click()
    else if (action === "backdrop") await page.mouse.click(4, 4)
    else await page.keyboard.press("Escape")
    await expect(dialog).toHaveCount(0)
    await expect(assign).toBeFocused()
  }
  await assign.click()
  const issue = dialog.getByRole("combobox", { name: translate("navigation.issue") })
  const session = dialog.getByRole("combobox", { name: translate("navigation.session") })
  await issue.click()
  await page.getByRole("option", { name: "SHOP-101" }).click()
  await expect(issue).toContainText("SHOP-101")
  await expect(session).toContainText(translate("navigation.submission.unset"))
  await expect(save).toBeEnabled()
  await save.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole("heading", { level: 2, name: `${translate("submissions.assigned")} (${translate("number", { value: 1 })})`, exact: true })).toBeFocused()
  const notice = page.getByText(translate("navigation.submission.assigned"), { exact: true })
  await expect(notice).toBeVisible()
  await page.keyboard.press("F6")
  expect(await notice.evaluate(element =>
    document.activeElement?.contains(element) && document.activeElement !== document.body
  )).toBe(true)
  await page.keyboard.press("Escape")
  await expect(notice).toBeHidden()
}
