import { expect, type Locator, type Page } from "@playwright/test"

export async function bounds(locator: Locator) {
  const box = await locator.boundingBox()
  if (box === null) throw new Error("Missing bounds for " + locator.toString())
  return box
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  try {
    await page.mouse.move(to.x, to.y, { steps: 10 })
  } finally {
    await page.mouse.up()
  }
}

export async function drawRectangle(page: Page, target: Locator, rect: { x: number; y: number; w: number; h: number }) {
  await target.scrollIntoViewIfNeeded()
  const box = await bounds(target)
  const point = (x: number, y: number) => ({ x: box.x + box.width * x, y: box.y + box.height * y })
  await drag(page, point(rect.x, rect.y), point(rect.x + rect.w, rect.y + rect.h))
}

// The character bounds move when the web font replaces the fallback font, so they are read once every font has loaded.
async function characterBounds(passage: Locator, index: number) {
  return passage.evaluate(async (root, offset) => {
    await document.fonts.ready
    for (const segment of root.querySelectorAll("[data-start]")) {
      const start = Number(segment.getAttribute("data-start"))
      const text = segment.firstChild
      if (!(text instanceof Text) || offset < start || offset >= start + text.length) continue
      const range = document.createRange()
      range.setStart(text, offset - start)
      range.setEnd(text, offset - start + 1)
      const { left, right, top, height } = range.getBoundingClientRect()
      return { left, right, middle: top + height / 2 }
    }
    throw new Error(`Missing character at ${String(offset)}`)
  }, index)
}

export async function selectPassage(page: Page, passage: Locator, start: number, end: number) {
  await passage.scrollIntoViewIfNeeded()
  const first = await characterBounds(passage, start)
  const last = await characterBounds(passage, end - 1)
  await drag(page, { x: first.left + 1, y: first.middle }, { x: last.right - 1, y: last.middle })
}

export async function saveNote(page: Page, field: Locator, note: string) {
  await field.fill(note)
  const [response] = await Promise.all([
    page.waitForResponse((response) =>
      response.request().method() === "POST" && /^\/api\/reviews\/[^/]+\/markers$/u.test(new URL(response.url()).pathname)),
    page.getByRole("button", { name: "Mentés", exact: true }).click(),
  ])
  expect(response.ok(), await response.text()).toBe(true)
  await expect(field).toHaveCount(0)
}
