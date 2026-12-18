import { expect, type Page } from "@playwright/test"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { seedDesk } from "../../../fixtures/prototype-parity/shell-navigation/decisions.ts"
import { overlayFooter, rectangles, search } from "../../../goldens/prototype-parity/shell-navigation/shell.ts"
import { activeReviewId } from "./review.ts"
import { proveOverlayFooter } from "./footprint.ts"
import { compareScene, openReference, queueScene, ready, report, type Scene } from "./scene.ts"
import { deskTest } from "../shared/service.ts"

const test = deskTest()
test.use({ viewport: queue.viewport, colorScheme: queue.colorScheme })

const palette = (page: Page) => page.getByRole("dialog", { name: "Keresés" })
const field = (page: Page) => palette(page).getByPlaceholder("Keresés...")
const preview = (page: Page) => page.locator('section[aria-label="Előnézet"] header')

async function openPalette(page: Page, query: string) {
  await page.keyboard.press("Control+k")
  await expect(field(page)).toBeFocused()
  await field(page).fill(query)
}

const kereso: Scene = {
  ...queueScene,
  filename: "kereso.png",
  rectangles: rectangles["kereso.png"],
  masks: [overlayFooter.rectangle],
  drive: async (page) => {
    await ready(page)
    await page.keyboard.press("j")
    await expect(preview(page)).toContainText(search.selected)
    await openPalette(page, search.query)
    await expect(palette(page).locator('[data-slot="command-group"]')).toHaveCount(2)
    await palette(page).evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished)))
  },
}

async function readPalette(page: Page) {
  await palette(page).evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((a) => a.finished)))
  const box = await palette(page).boundingBox()
  const groups = await palette(page).locator('[data-slot="command-group"]').evaluateAll((elements) => elements.map((group) => ({
    heading: group.querySelector("[cmdk-group-heading]")?.textContent,
    items: [...group.querySelectorAll('[data-slot="command-item"]')].map((item) => item.textContent),
  })))
  const empty = await palette(page).locator('[data-slot="command-empty"]').allTextContents()
  return { box, groups, empty, value: await field(page).inputValue() }
}

const selected = (page: Page) => palette(page).locator('[data-slot="command-item"][data-selected="true"]').textContent()

// Arrow keys move the selection, and Enter opens the selected item's screen.
async function walk(page: Page) {
  const moves = [await selected(page)]
  for (const key of ["ArrowDown", "ArrowDown", "ArrowUp", "End", "Home"]) {
    await page.keyboard.press(key)
    moves.push(await selected(page))
  }
  return moves
}

async function journey(page: Page, deskUrl?: string) {
  await ready(page)
  const states = []
  await openPalette(page, "")
  states.push(await readPalette(page))
  await field(page).fill("qqqq")
  states.push(await readPalette(page))
  await field(page).fill(search.query)
  states.push(await readPalette(page))
  const moves = await walk(page)
  await page.keyboard.press("Enter")
  await expect(palette(page)).toBeHidden()
  const review = await page.getByRole("heading", { level: 1 }).textContent()
  const reviewId = deskUrl ? await activeReviewId(page, deskUrl) : undefined
  await openPalette(page, search.query)
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await expect(palette(page)).toBeHidden()
  await expect(page.locator('section[aria-label="Döntések"]')).toBeVisible()
  return { states, moves, review, reviewId }
}

test("the palette groups, moves and opens like the prototype", async ({ page, deskUrl }) => {
  await openReference(page)
  const reference = await journey(page)
  expect(reference.states[2]?.groups).toEqual(search.groups)
  expect(reference.review).toBe(search.groups[0]?.items[0])

  const { savedId } = await seedDesk(deskUrl)
  await page.goto(deskUrl)
  const product = await journey(page, deskUrl)
  expect(product.reviewId).toBe(savedId("r-carousel"))
  expect(product.review).toBe(reference.review)
  expect(product.states.map(({ box, empty, value }) => ({ box, empty, value })))
    .toEqual(reference.states.map(({ box, empty, value }) => ({ box, empty, value })))
  expect.soft(product.moves).toEqual(reference.moves)
  expect.soft(product.states).toEqual(reference.states)
})

test("Escape keeps the palette's search text", async ({ page, deskUrl }) => {
  await seedDesk(deskUrl)
  await page.goto(deskUrl)
  await ready(page)
  await openPalette(page, search.query)
  await page.keyboard.press("Escape")
  await expect(palette(page)).toBeVisible()
  await expect(field(page)).toHaveValue(search.query)
  await expect(field(page)).toBeFocused()
  await page.keyboard.press("Control+k")
  await expect(palette(page)).toBeHidden()
  await page.keyboard.press("Control+k")
  await expect(field(page)).toHaveValue("")
})

test("Kereső matches the prototype", async ({ page, browser, deskUrl }) => {
  const images = await compareScene(kereso, page, browser, async (product) => {
    await seedDesk(deskUrl)
    await product.goto(deskUrl)
  })
  const { groups } = await readPalette(page)
  expect.soft(groups).toEqual(search.groups)
  await proveOverlayFooter(page, images.checking)
  expect(report(kereso, images).outside, "different pixels outside the footer button and its overlay blur").toBe(0)
})
