import type { Language } from "@easter-review-desk/contract/domain/language"
import { catalogues } from "../../app-routes/decision-language.ts"
import { expect, type Page } from "@playwright/test"
import { apronPlus, markNote } from "../../../fixtures/extension-flows/marks.ts"
import { revealedMark, variantsSample } from "../../../fixtures/extension-flows/variants.ts"
import { markScene, ownership } from "../../../goldens/extension-flows/marks.ts"
import { variantsScene } from "../../../goldens/extension-flows/variants.ts"
import { bridgeReady, drawButton } from "../../extension-flows/chrome.ts"
import { settledFrames } from "../../extension-flows/frames.ts"

export async function showFrames(page: Page, count: number, language: Language = "hu") {
  await bridgeReady(page, language)
  for (let index = 0; index < count; index++) {
    await expect(page.locator("iframe").nth(index).contentFrame().locator("#summary")).toBeVisible()
  }
  await settledFrames(page, "fit", count)
}

export async function showVariants(page: Page) {
  const { review } = await variantsSample(variantsScene.key)
  const { selector } = revealedMark(review)
  const frames = page.locator("iframe")
  await expect(frames).toHaveCount(review.options.length)
  for (const [index, option] of review.options.entries()) {
    await expect(frames.nth(index)).toHaveAttribute("title", option.label)
    await expect(frames.nth(index).contentFrame().locator("#summary")).toBeVisible()
  }
  await expect(frames.first().contentFrame().locator(selector)).toBeInViewport()
}

export function markImageName(language: Language) {
  return catalogues[language].editors.html.markImage.replace("<part>{{n, number(useGrouping: false)}}</part>", ownership[2].n)
}

export async function showMark(page: Page, saved: boolean, language: Language = "hu") {
  const { html, mark, save } = catalogues[language].editors
  await page.setViewportSize(markScene.viewport)
  await showFrames(page, 1, language)
  await drawButton(page, language).click()
  const frame = page.frameLocator("iframe")
  await expect(frame.locator("html")).toHaveCSS("touch-action", "none")
  // The drawing hint moves the iframe. A pointer move can still land on the
  // parent iframe element until Chrome routes input to the child button.
  const plus = frame.locator(apronPlus)
  do {
    await plus.hover()
  } while (!await plus.evaluate(button => button.matches(":hover")))
  await plus.click()
  const image = html.markedPage
  await expect(page.locator("form").getByRole("img", { name: image })).toHaveJSProperty("complete", true)
  await page.getByRole("textbox", { name: mark.note, exact: true }).fill(markNote)
  await page.locator("iframe").evaluate((frame) => {
    for (let node = frame.parentElement; node; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight) node.scrollTop = node.scrollHeight
    }
  })
  if (!saved) return
  await page.getByRole("button", { name: save, exact: true }).press("Enter")
  const row = page.getByRole("region", { name: mark.title, exact: true }).getByRole("listitem").filter({ hasText: markNote })
  // Disable the entrance before Chrome creates a transform layer. Finishing
  // it at screenshot time can leave the rounded edges rasterized differently.
  await page.addStyleTag({
    content: '[data-slot="dialog-content"], [data-slot="dialog-overlay"] { animation: none !important }',
  })
  await row.getByRole("button", { name: markImageName(language), exact: true }).click()
  const dialog = page.getByRole("dialog", { name: markImageName(language), exact: true })
  await expect(dialog.getByRole("img", { name: image })).toHaveJSProperty("complete", true)
}
