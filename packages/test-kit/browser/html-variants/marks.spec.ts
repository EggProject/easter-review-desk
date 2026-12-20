import { contains, rendered, matches } from "../../src/browser/rendered.ts"
import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { options } from "./config.ts"
import { expect, type Locator, type Page } from "@playwright/test"
import { provideCaptureHandshake } from "../frame-messages/capture-handshake.ts"
import { markNumbers, observeFrames } from "../frame-messages/instrumentation.ts"
import { test, type VariantMarksDesk } from "./marks-fixture.ts"
import { CART_VARIANTS } from "./samples.ts"

// Chromium 159 halves the viewport of an out-of-process iframe at deviceScaleFactor 2.
test.use({ viewport: options.viewport, deviceScaleFactor: options.deviceScaleFactor, colorScheme: options.colorScheme })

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
  await enlarged.evaluate(async dialog => {
    await Promise.all(dialog.getAnimations().map(animation => animation.finished))
  })
  const frame = enlarged.locator("iframe").contentFrame()
  const document = frame.locator("html")
  await expect(frame.locator("h1")).toBeVisible()
  expect(await rendered(document, () => markNumbers(document), contains("1"))).toContain("1")
  return { enlarged, frame, document, region: enlarged.getByRole("region", { name: "Jelölések" }) }
}

// Picks the heading of variant A in the enlarged window and saves an own mark on it.
async function markEnlargedHeading(page: Page) {
  const opened = await openEnlargedA(page)
  const { enlarged, frame, document, region } = opened
  await enlarged.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await expect(document).toHaveCSS("touch-action", "none")
  // The drawing hint moves the iframe. Confirm Chrome is targeting the heading.
  const heading = frame.locator("h1")
  await enlarged.locator("iframe").scrollIntoViewIfNeeded()
  await heading.hover()
  await expect(frame.locator("h1:hover")).toBeVisible()
  await heading.click()
  await expect(enlarged.locator("form").getByRole("img", { name: "A megjelölt HTML-oldal" })).toBeVisible()
  const anchor = await page.evaluate(() => {
    for (const { data } of window.deskTrace ?? []) {
      if (typeof data === "object" && data && "desk" in data && data.desk === "draft" && "anchor" in data) return data.anchor
    }
    return undefined
  })
  expect(anchor).toMatchObject({ text: await heading.innerText() })
  await enlarged.getByRole("textbox", { name: "Mit látsz itt?" }).fill(ownNote)
  await enlarged.getByRole("button", { name: "Mentés", exact: true }).press("Enter")
  await expect(region.getByRole("listitem").filter({ hasText: ownNote })).toHaveCount(1)
  expect(await rendered(document, () => markNumbers(document), matches(["1", "2"]))).toEqual(["1", "2"])
  return opened
}

test.beforeEach(async ({ page, desk }) => {
  await observeFrames(page)
  await provideCaptureHandshake(page)
  await desk.open()
})

test("edits and deletes only the selected HTML variant mark by keyboard", async ({ page, desk }) => {
  const { enlarged, document, region } = await markEnlargedHeading(page)
  const rows = region.getByRole("listitem")
  const original = await storedMarks(desk)
  const own = original.find(marker => marker.author === "user")
  const agents = original.filter(marker => marker.author === "agent")
  if (!own) throw new Error("Missing saved user mark")
  expect(own.picture).toBeDefined()
  expect(own.anchor).toBeDefined()
  expect(await readMarkRows(region)).toEqual([agentRow, ownRow(true)])
  const checkColor = async (color: string) => {
    expect(await rendered(document, () => overlayColor(document, "2"), matches(color))).toBe(color)
  }
  await checkColor("oklch(0.546 0.245 262.881)")

  const activate = async (name: string) => {
    const button = region.getByRole("button", { name, exact: true })
    await expect(button).toBeEnabled()
    await button.focus()
    await expect(button).toBeFocused()
    await page.keyboard.press("Enter")
  }
  const marks = `/api/reviews/${encodeURIComponent(desk.reviewId)}/markers`
  const marker = reviewsRoutes.marker.replace(":reviewId", encodeURIComponent(desk.reviewId))
    .replace(":markerId", encodeURIComponent(own.id))
  const write = async (method: "PATCH" | "DELETE", name: string) => {
    const response = page.waitForResponse(result =>
      result.request().method() === method && new URL(result.url()).pathname === marker)
    await activate(name)
    expect((await response).ok()).toBe(true)
  }
  await activate("2. jelölés szerkesztése")
  await region.getByRole("textbox", { name: "A 2. jelölés szövege" }).fill(rewrittenNote)
  await activate("Zöld")
  await write("PATCH", "Mentés")
  await expect(rows.filter({ hasText: rewrittenNote })).toHaveCount(1)
  await expect(enlarged).toBeVisible()
  await checkColor("oklch(0.627 0.194 149.214)")
  expect(await readMarkRows(region)).toEqual([agentRow, ownRow(true)])
  const edited = await storedMarks(desk)
  expect(edited.find(marker => marker.author === "user")).toEqual({ ...own, note: rewrittenNote, color: "green" })
  expect(edited.filter(marker => marker.author === "agent")).toEqual(agents)

  // Base UI restores popup focus again on the next frame when the editor unmounts.
  await expect(enlarged).toBeFocused()
  await enlarged.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => { resolve() })))
  await expect(enlarged).toBeFocused()
  await write("DELETE", "2. jelölés törlése")
  await expect(rows).toHaveCount(1)
  expect(await rendered(document, () => markNumbers(document), matches(["1"]))).toEqual(["1"])
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  await expect(enlarged).toBeVisible()
  expect(await readMarkRows(region)).toEqual([agentRow])
  expect(await storedMarks(desk)).toEqual(agents)
  expect(desk.writes).toEqual([
    `POST ${marks}`, `PATCH ${marks}/${encodeURIComponent(own.id)}`, `DELETE ${marks}/${encodeURIComponent(own.id)}`,
  ])
})

test("a decided variants review shows the own enlarged HTML mark without edit or delete", async ({ page, desk }) => {
  const { enlarged, region } = await markEnlargedHeading(page)
  expect(await readMarkRows(region)).toEqual([agentRow, ownRow(true)])
  await enlarged.getByRole("button", { name: "Ezt választom" }).press("Enter")
  await expect(enlarged).toHaveCount(0)
  const decision = reviewsRoutes.decide.replace(":reviewId", encodeURIComponent(desk.reviewId))
  const decided = page.waitForResponse((response) =>
    response.request().method() === "POST" && new URL(response.url()).pathname === decision)
  await page.getByRole("button", { name: "Elfogadom", exact: true }).click()
  expect((await decided).status()).toBe(200)
  expect((await desk.readReview()).status).toBe("decided")

  await desk.open()
  const closed = await openEnlargedA(page)
  await expect(closed.region.getByRole("listitem")).toHaveCount(2)
  expect(await readMarkRows(closed.region)).toEqual([agentRow, ownRow(false)])
  await expect(closed.enlarged.getByRole("button", { name: "Jelölés rajzolása" })).toBeDisabled()
})
