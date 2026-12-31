import { expect, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { seedDesk } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/decisions"
import { frame } from "../../../goldens/review-flows/shell-navigation/shell.ts"
import { activeReviewId, openReview, title, waitingReviews } from "./review.ts"
import { seededTest } from "../shared/service.ts"

const test = seededTest(seedDesk, queue.clock)
test.use({ viewport: queue.viewport, colorScheme: queue.colorScheme })

const maximize = (page: Page) => page.locator("header", { has: title(page) }).getByRole("button", { name: "Teljes képernyő", exact: true })
const restore = (page: Page) => page.getByRole("button", { name: /^Kilépés a teljes képernyőből/ })
const back = (page: Page) => page.getByRole("button", { name: "Vissza", exact: true })
const panel = (page: Page) => page.locator('[data-slot="resizable-panel"]').nth(1)

// Whether the sidebar, the review header and the decision panel draw their own centre, or the full screen viewer covers them.
async function shellShows(page: Page) {
  const parts = [page.locator('[data-slot="sidebar-inner"]'), back(page), panel(page)]
  const boxes = await Promise.all(parts.map(async (part) => {
    const box = await part.boundingBox()
    if (!box) throw new Error("Missing shell part")
    return box
  }))
  return page.evaluate((boxes) => boxes.map(({ x, y, width, height }, index) => {
    const hit = document.elementFromPoint(x + width / 2, y + height / 2)
    return !!hit?.closest(['[data-slot="sidebar"]', "header", '[data-slot="resizable-panel"] + [data-slot="resizable-handle"] + [data-slot="resizable-panel"]'][index] ?? "")
  }), boxes)
}

test("full screen hides the shell and Escape restores the same item on all nine kinds", async ({ page, deskUrl, seed }) => {
  const { savedId } = seed
  const reviews = await waitingReviews(deskUrl)
  await page.goto(deskUrl)
  for (const { key, kind, viewer } of frame.kinds) {
    const review = reviews.find(({ id }) => id === savedId(key))
    if (!review) throw new Error(`Missing ${key}`)
    expect(review.kind).toBe(kind)
    await openReview(page, review.title)
    await expect(page.locator(viewer).first()).toBeVisible()
    await expect(panel(page)).not.toHaveAttribute("aria-hidden", "true")
    expect(await shellShows(page)).toEqual([true, true, true])
    expect(await activeReviewId(page, deskUrl)).toBe(review.id)
    await maximize(page).click()
    await expect(restore(page)).toBeVisible()
    await expect(page.getByRole("heading", { level: 2, name: review.title, exact: true })).toBeVisible()
    expect(await shellShows(page)).toEqual([false, false, false])
    await expect(panel(page)).toHaveAttribute("aria-hidden", "true")
    await page.locator('h2').filter({ hasText: review.title }).click()
    await page.keyboard.press("Escape")
    await expect(restore(page)).toBeHidden()
    await expect(title(page)).toHaveText(review.title)
    await expect(maximize(page)).toBeVisible()
    await expect(page.locator(viewer).first()).toBeVisible()
    await expect(panel(page)).not.toHaveAttribute("aria-hidden", "true")
    expect(await shellShows(page)).toEqual([true, true, true])
    expect(await activeReviewId(page, deskUrl)).toBe(review.id)
    await back(page).click()
  }
})

// The header row breaks at narrow widths: every control stays inside the window and off the title.
async function header(page: Page) {
  return page.locator("header", { has: page.locator("h1") }).evaluate((element) => {
    const heading = element.querySelector("h1")
    if (!heading) throw new Error("Missing title")
    const box = (node: Element) => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return { x, y, width, height }
    }
    const range = document.createRange()
    range.selectNodeContents(heading)
    const textLines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size
    const controls = [...element.querySelectorAll("button")].map((button) => {
      const bounds = box(button)
      const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
      return {
        name: button.getAttribute("aria-label") ?? button.innerText.trim(), box: bounds,
        disabled: button.disabled, reachable: button.contains(hit),
        visible: button.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
      }
    })
    return { title: box(heading), textLines, controls, rows: new Set(controls.map(({ box }) => Math.round(box.y))).size }
  })
}

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test("the overlap measure reports a covered title", () => {
  const title = { x: 10, y: 10, width: 100, height: 20 }
  expect(overlaps(title, title)).toBe(true)
  expect(overlaps(title, { x: 109, y: 29, width: 5, height: 5 })).toBe(true)
  expect(overlaps(title, { x: 110, y: 10, width: 5, height: 5 })).toBe(false)
  expect(overlaps(title, { x: 10, y: 30, width: 5, height: 5 })).toBe(false)
})

test("the review header breaks into rows at 390 and 320 CSS pixels", async ({ page, deskUrl, seed }) => {
  const { savedId } = seed
  const reviews = await waitingReviews(deskUrl)
  await page.goto(deskUrl)
  for (const { key } of frame.kinds) {
    const name = reviews.find(({ id }) => id === savedId(key))?.title
    if (!name) throw new Error(`Missing ${key}`)
    await page.setViewportSize(queue.viewport)
    await openReview(page, name)
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: queue.viewport.height })
      const measured = await header(page)
      console.log(key, width, JSON.stringify(measured))
      expect(measured.rows, `${key} at ${String(width)}`).toBeGreaterThan(1)
      if (key === "r-checkout1") expect(measured.textLines).toBeGreaterThan(1)
      expect(measured.controls.map(({ name }) => name)).toEqual(frame.controls)
      for (const control of measured.controls) {
        const disabled = (control.name === "Előző váró" && reviews.at(0)?.id === savedId(key))
          || (control.name === "Következő váró" && reviews.at(-1)?.id === savedId(key))
        expect(control.disabled, control.name).toBe(disabled)
        if (!disabled) expect(control.reachable, control.name).toBe(true)
        expect(control.box.y).toBeGreaterThanOrEqual(0)
        expect(control.box.y + control.box.height).toBeLessThanOrEqual(queue.viewport.height)
        expect(control.visible, control.name).toBe(true)
        expect(control.box.x, control.name).toBeGreaterThanOrEqual(0)
        expect(control.box.x + control.box.width, control.name).toBeLessThanOrEqual(width)
        expect(overlaps(control.box, measured.title), `${control.name} covers the title of ${key}`).toBe(false)
      }
      await expect(maximize(page)).toBeInViewport()
    }
    await page.setViewportSize(queue.viewport)
    await back(page).click()
  }
})
