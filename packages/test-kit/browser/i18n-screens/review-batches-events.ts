import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { expect, type Page } from "@playwright/test"

export async function exerciseBatches(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const detail = page.locator("[data-batch-detail]")
  const frame = detail.locator("[data-frame-id]")
  const width = page.getByRole("group", { name: translate("editors.batch.width"), exact: true })
  const narrow = width.getByRole("button", { name: translate("editors.pixels", { width: 640 }), exact: true })
  const wide = width.getByRole("button", { name: translate("editors.pixels", { width: 960 }), exact: true })
  const note = detail.getByRole("textbox", { name: translate("editors.batch.comment"), exact: true })
  const save = detail.getByRole("button", { name: translate("editors.batch.saveComment") })

  await expect(frame).toHaveAttribute("data-frame-id", "checkout")
  await page.keyboard.press("ArrowRight")
  await expect(frame).toHaveAttribute("data-frame-id", "confirmation")
  await expect(detail).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await expect(frame).toHaveAttribute("data-frame-id", "checkout")
  await expect(save).toBeDisabled()
  await note.fill("Check the amount")
  await expect(save).toBeEnabled()
  await expect(wide).toBeDisabled()
  await note.press("ArrowRight")
  await expect(frame).toHaveAttribute("data-frame-id", "checkout")
  await note.press("Escape")
  await expect(note).toHaveValue("")
  await expect(save).toBeDisabled()
  await expect(wide).toBeEnabled()
  await wide.click()
  await expect(frame).toHaveAttribute("data-frame-id", "confirmation")
  await expect(wide).toHaveAttribute("aria-pressed", "true")
  await narrow.click()
  await expect(frame).toHaveAttribute("data-frame-id", "checkout")
  await expect(narrow).toHaveAttribute("aria-pressed", "true")
}
