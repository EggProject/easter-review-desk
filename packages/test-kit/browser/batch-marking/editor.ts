import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { expect, type Locator, type Page } from "@playwright/test"

export const colorNames = ["Piros", "Kék", "Zöld", "Sárga", "Lila"]
export const sampleRect = { x: 0.10, y: 0.55, w: 0.90 - 0.10, h: 0.75 - 0.55 }

export function editor(page: Page) {
  const detail = page.locator("[data-batch-detail]")
  return {
    detail,
    frame: detail.locator("[data-frame-id]"),
    picture: detail.getByRole("img"),
    mark: detail.getByRole("textbox", { name: "Mit látsz itt?" }),
    whole: detail.getByRole("textbox", { name: "Megjegyzés az egész képhez" }),
    save: detail.getByRole("button", { name: "Mentés", exact: true }),
    change: detail.getByRole("button", { name: "Változtatni X" }),
    ok: detail.getByRole("button", { name: "Rendben A" }),
    colors: detail.getByRole("group", { name: "A jelölés színe" }),
    verdict: detail.locator("[data-frame-id] > div:first-child [data-slot=badge]"),
    preview: detail.locator("[data-mark-preview]"),
    draft: detail.locator("[data-mark-draft]"),
  }
}

export async function drag(
  page: Page,
  picture: Locator,
  during?: () => Promise<void>,
  end = { x: 0.9, y: 0.75 }
) {
  expect(await rendered(picture, () => picture.evaluate((img) => img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0), matches(true))).toBe(true)
  await picture.scrollIntoViewIfNeeded()
  const bounds = await picture.boundingBox()
  if (!bounds) throw new Error("Missing image bounds")
  await page.mouse.move(bounds.x + bounds.width * 0.1, bounds.y + bounds.height * 0.55)
  await page.mouse.down()
  try {
    await page.mouse.move(bounds.x + bounds.width * end.x, bounds.y + bounds.height * end.y, { steps: shared.scenarios.dragSteps })
    await during?.()
  } finally {
    await page.mouse.up()
  }
}

export async function insideViewport(locator: Locator) {
  await expect(locator).toBeInViewport({ ratio: 1 })
  expect(await locator.evaluate((element) => {
    const box = element.getBoundingClientRect()
    return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth
  })).toBe(true)
}

export function overlayGeometry(shape: Locator) {
  return shape.evaluate((element) => {
    if (!(element instanceof HTMLElement)) throw new Error("Missing marker element")
    const { left, top, width, height } = element.style
    return { left, top, width, height }
  })
}

export async function saveMark(page: Page, text: string) {
  const ui = editor(page)
  await ui.change.click()
  await drag(page, ui.picture)
  await ui.mark.fill(text)
  await ui.save.click()
  await expect(ui.detail).toBeFocused()
}

export async function saveNote(page: Page, text: string) {
  const ui = editor(page)
  await ui.whole.fill(text)
  const save = ui.detail.getByRole("button", { name: "Megjegyzés mentése" })
  await save.click()
  await expect(save).toBeDisabled()
  await expect(ui.ok).toBeEnabled()
}
