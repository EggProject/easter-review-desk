import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { expect, type Locator, type Page } from "@playwright/test"

export function editor(page: Page) {
  const detail = page.locator("[data-batch-detail]")
  const reviewedHeading = page.getByRole("heading", {
    name: /^Átnézett képek \(/,
  })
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
    draft: detail.locator("[data-mark-draft]"),
    list: page.locator("[data-batch-list]"),
    reviewedHeading,
    reviewed: page.getByRole("region", { name: /^Átnézett képek \(/ }),
    restOk: page.getByRole("button", { name: "A többi rendben", exact: true }),
    close: page.getByRole("button", { name: "Lezárás", exact: true }),
  }
}

export async function drag(
  page: Page,
  picture: Locator,
  start = { x: 0.1, y: 0.55 },
  end = { x: 0.9, y: 0.75 }
) {
  expect(await rendered(picture, () =>
      picture.evaluate(
        (img) =>
          img instanceof HTMLImageElement &&
          img.complete &&
          img.naturalWidth > 0
      ), matches(true)))
    .toBe(true)
  await picture.scrollIntoViewIfNeeded()
  const bounds = await picture.boundingBox()
  if (!bounds) throw new Error("Missing image bounds")
  await page.mouse.move(
    bounds.x + bounds.width * start.x,
    bounds.y + bounds.height * start.y
  )
  await page.mouse.down()
  try {
    await page.mouse.move(
      bounds.x + bounds.width * end.x,
      bounds.y + bounds.height * end.y,
      { steps: shared.scenarios.dragSteps }
    )
  } finally {
    await page.mouse.up()
  }
}

export async function saveMark(
  page: Page,
  text: string,
  start?: { x: number; y: number },
  end?: { x: number; y: number }
) {
  const ui = editor(page)
  await ui.change.click()
  await drag(page, ui.picture, start, end)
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

export function overlayGeometry(shape: Locator) {
  return shape.evaluate((element) => {
    if (!(element instanceof HTMLElement)) {
      throw new Error("Missing marker element")
    }
    const { left, top, width, height } = element.style
    return { left, top, width, height }
  })
}

export async function scrollCardAndAncestorsToTop(locator: Locator) {
  await locator.evaluate((element) => {
    let current: HTMLElement | null =
      element instanceof HTMLElement ? element : element.parentElement
    while (current) {
      current.scrollTop = 0
      current.scrollLeft = 0
      current = current.parentElement
    }
  })
}

export async function insideViewport(locator: Locator) {
  await expect(locator).toBeInViewport({ ratio: 1 })
  expect(
    await locator.evaluate((element) => {
      const box = element.getBoundingClientRect()
      return (
        box.top >= 0 &&
        box.bottom <= innerHeight &&
        box.left >= 0 &&
        box.right <= innerWidth
      )
    })
  ).toBe(true)
}

export async function reopenFreshSeries(page: Page) {
  const loads = page.locator("[data-fixture-load]")
  const previous = await loads.getAttribute("data-fixture-load")
  await page.getByRole("button", { name: /Megnyitás/ }).click()
  await expect(loads).not.toHaveAttribute("data-fixture-load", previous ?? "")
  await expect(editor(page).frame).toBeVisible()
}

export async function clickWithMouse(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  if (!box) throw new Error("Missing control bounds")
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}
