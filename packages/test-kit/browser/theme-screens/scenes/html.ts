import { expect, type Page } from "@playwright/test"
import { apronPlus, markNote } from "../../../fixtures/extension-flows/marks.ts"
import { revealedMark, variantsSample } from "../../../fixtures/extension-flows/variants.ts"
import { markScene } from "../../../goldens/extension-flows/marks.ts"
import { variantsScene } from "../../../goldens/extension-flows/variants.ts"
import { bridgeReady, drawButton } from "../../extension-flows/chrome.ts"
import { settledFrames } from "../../extension-flows/frames.ts"

export async function showFrames(page: Page, count: number) {
  await bridgeReady(page)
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

export async function showMark(page: Page, saved: boolean) {
  await page.setViewportSize(markScene.viewport)
  await showFrames(page, 1)
  await drawButton(page).click()
  const frame = page.frameLocator("iframe")
  await expect(frame.locator("html")).toHaveCSS("touch-action", "none")
  // The drawing hint moves the iframe. A pointer move can still land on the
  // parent iframe element until Chrome routes input to the child button.
  const plus = frame.locator(apronPlus)
  do {
    await plus.hover()
  } while (!await plus.evaluate(button => button.matches(":hover")))
  await plus.click()
  const image = "A megjelölt HTML-oldal"
  await expect(page.locator("form").getByRole("img", { name: image })).toHaveJSProperty("complete", true)
  await page.getByRole("textbox", { name: "Mit látsz itt?" }).fill(markNote)
  await page.locator("iframe").evaluate((frame) => {
    for (let node = frame.parentElement; node; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight) node.scrollTop = node.scrollHeight
    }
  })
  if (!saved) return
  await page.getByRole("button", { name: "Mentés", exact: true }).press("Enter")
  const row = page.getByRole("region", { name: "Jelölések" }).getByRole("listitem").filter({ hasText: markNote })
  // Disable the entrance before Chrome creates a transform layer. Finishing
  // it at screenshot time can leave the rounded edges rasterized differently.
  await page.addStyleTag({
    content: '[data-slot="dialog-content"], [data-slot="dialog-overlay"] { animation: none !important }',
  })
  await row.getByRole("button", { name: /jelölés képe$/ }).click()
  const dialog = page.getByRole("dialog", { name: /jelölés képe$/ })
  await expect(dialog.getByRole("img", { name: image })).toHaveJSProperty("complete", true)
}
