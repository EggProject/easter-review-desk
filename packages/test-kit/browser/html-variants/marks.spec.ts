import { expect, type Locator, type Page } from "@playwright/test"
import { provideCaptureHandshake } from "../frame-messages/capture-handshake.ts"
import { markNumbers, observeFrames } from "../frame-messages/instrumentation.ts"
import { test, type VariantMarksDesk } from "./marks-fixture.ts"
import { CART_VARIANTS } from "./samples.ts"

// Chromium 159 halves the viewport of an out-of-process iframe at deviceScaleFactor 2.
test.use({ viewport: { width: 1400, height: 1300 }, deviceScaleFactor: 1, colorScheme: "light" })

const ownNote = "A cím túl közel van a fejléchez."
const rewrittenNote = "A cím a fejléc alatt is túl közel van."
const agentRow = { n: "1", author: "Agent", edit: false, remove: false }
const ownRow = (actions: boolean) => ({ n: "2", author: "Te", edit: actions, remove: actions })

async function storedMarks(desk: VariantMarksDesk) {
  return (await desk.readReview()).markers
}

// The badge number, the author line and the row's own edit and delete buttons.
function readMarkRows(region: Locator) {
  return region.getByRole("listitem").evaluateAll((items) => items.map((item) => ({
    n: item.querySelector('[data-slot="badge"]')?.textContent ?? "",
    author: item.querySelector("button span span")?.textContent ?? "",
    edit: item.querySelector('[aria-label$=". jelölés szerkesztése"]') !== null,
    remove: item.querySelector('[aria-label$=". jelölés törlése"]') !== null,
  })))
}

// The fill of the numbered badge that the frame draws over the page.
function overlayColor(document: Locator, number: string) {
  return document.evaluate((element, label) => {
    const layer = element.ownerDocument.defaultView?.frameTrace?.layer
    const badge = Array.from(layer?.querySelectorAll("span") ?? []).find((item) => item.textContent === label)
    return badge ? getComputedStyle(badge).backgroundColor : undefined
  }, number)
}

async function openEnlargedA(page: Page) {
  await page.getByRole("button", { name: `${CART_VARIANTS[0].label} nagyítása` }).click()
  const enlarged = page.getByRole("dialog")
  await expect(enlarged).toBeVisible()
  const frame = enlarged.locator("iframe").contentFrame()
  const document = frame.locator("html")
  await expect(frame.locator("h1")).toBeVisible()
  await expect.poll(() => markNumbers(document)).toContain("1")
  return { enlarged, frame, document, region: enlarged.getByRole("region", { name: "Jelölések" }) }
}

// Picks the heading of variant A in the enlarged window and saves an own mark on it.
async function markEnlargedHeading(page: Page) {
  const opened = await openEnlargedA(page)
  const { enlarged, frame, document, region } = opened
  await enlarged.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await expect(document).toHaveCSS("touch-action", "none")
  await frame.locator("h1").click()
  await expect(enlarged.locator("form").getByRole("img", { name: "A megjelölt HTML-oldal" })).toBeVisible()
  await enlarged.getByRole("textbox", { name: "Mit látsz itt?" }).fill(ownNote)
  await enlarged.getByRole("button", { name: "Mentés", exact: true }).press("Enter")
  await expect(region.getByRole("listitem").filter({ hasText: ownNote })).toHaveCount(1)
  await expect.poll(() => markNumbers(document)).toEqual(["1", "2"])
  return opened
}

test.beforeEach(async ({ page, desk }) => {
  await observeFrames(page)
  await provideCaptureHandshake(page)
  await desk.open()
})

test("rewrites and deletes an own mark in the enlarged HTML variant at once while the agent mark stays", async ({ page, desk }) => {
  const { enlarged, document, region } = await markEnlargedHeading(page)
  expect(await readMarkRows(region)).toEqual([agentRow, ownRow(true)])
  const before = await storedMarks(desk)
  const own = before.find(({ author }) => author === "user")
  expect(own?.picture).toBeDefined()
  expect(own?.anchor).toBeDefined()
  const agent = before.filter(({ author }) => author === "agent")
  await expect.poll(() => overlayColor(document, "2")).toBe("oklch(0.546 0.245 262.881)")

  await region.getByRole("button", { name: "2. jelölés szerkesztése" }).press("Enter")
  await region.getByRole("textbox", { name: "A 2. jelölés szövege" }).fill(rewrittenNote)
  await region.getByRole("button", { name: "Zöld", exact: true }).press("Enter")
  await region.getByRole("button", { name: "Mentés", exact: true }).press("Enter")
  await expect(region.getByRole("listitem").filter({ hasText: rewrittenNote })).toHaveCount(1)
  await expect(enlarged).toBeVisible()
  await expect.poll(() => overlayColor(document, "2")).toBe("oklch(0.627 0.194 149.214)")
  expect(await readMarkRows(region)).toEqual([agentRow, ownRow(true)])
  const after = await storedMarks(desk)
  expect(after.find(({ author }) => author === "user")).toEqual({ ...own, note: rewrittenNote, color: "green" })
  expect(after.filter(({ author }) => author === "agent")).toEqual(agent)

  await region.getByRole("button", { name: "2. jelölés törlése" }).press("Enter")
  await expect(region.getByRole("listitem")).toHaveCount(1)
  await expect.poll(() => markNumbers(document)).toEqual(["1"])
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  await expect(enlarged).toBeVisible()
  expect(await readMarkRows(region)).toEqual([agentRow])
  expect(await storedMarks(desk)).toEqual(agent)
  const marks = `/api/reviews/${encodeURIComponent(desk.reviewId)}/markers`
  expect(desk.writes.map((write) => write.replace(/\/markers\/[^/]+$/, "/markers/:id"))).toEqual([
    `POST ${marks}`, `PATCH ${marks}/:id`, `DELETE ${marks}/:id`,
  ])
})

test("a decided variants review shows the own enlarged HTML mark without edit or delete", async ({ page, desk }) => {
  const { enlarged, region } = await markEnlargedHeading(page)
  expect(await readMarkRows(region)).toEqual([agentRow, ownRow(true)])
  await enlarged.getByRole("button", { name: "Ezt választom" }).press("Enter")
  await expect(enlarged).toHaveCount(0)
  const decided = page.waitForResponse((response) =>
    response.request().method() === "POST" && response.url().endsWith("/decisions"))
  await page.getByRole("button", { name: "Elfogadom", exact: true }).click()
  expect((await decided).status()).toBe(200)
  expect((await desk.readReview()).status).toBe("decided")

  await desk.open()
  const closed = await openEnlargedA(page)
  await expect(closed.region.getByRole("listitem")).toHaveCount(2)
  expect(await readMarkRows(closed.region)).toEqual([agentRow, ownRow(false)])
  await expect(closed.enlarged.getByRole("button", { name: "Jelölés rajzolása" })).toBeDisabled()
})
