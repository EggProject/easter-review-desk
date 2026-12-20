import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { evidenceRoot, parity, scale } from "../config.ts"
import { join } from "node:path"
import { expect, type Locator, type Page, type Response } from "@playwright/test"
import { pixels, type Rectangle as Box } from "../shared/compare.ts"
import { history, round } from "../../../fixtures/prototype-parity/ordinary-viewers/history.ts"
import { readDecisionDetail, setClock, sha256, uploadReview } from "../../app-routes/api.ts"
import { expectScreen, saveDecisionThroughPanel, waitForDecisionRows } from "../../app-routes/reads.ts"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"

const shots = '[data-testid="image-shot"]'
const stackedPng = join(evidenceRoot, "ordinary-viewers/decision-stacked.png")

type Layout = "side" | "stack"

/** The hashes of the viewer's pictures equal the expected ones, in the expected order. */
const sameOrdered = (actual: readonly (string | undefined)[], expected: readonly string[]) =>
  actual.length === expected.length && actual.every((hash, index) => hash === expected[index])

/** Two pictures stand next to each other, or the second one stands wholly below the first. */
const arranged = ([first, second]: readonly Box[], layout: Layout) => {
  if (!first || !second) return false
  return layout === "side"
    ? first.x + first.width <= second.x && first.y === second.y
    : first.y + first.height <= second.y && first.x === second.x
}

function centered(panes: readonly Box[], view: Box) {
  const [first, second] = panes
  if (!first || !second || panes.length !== 2 || !arranged(panes, "stack")) return false
  const visible = (pane: Box) => pane.width > 0 && pane.height > 0 &&
    pane.x >= view.x && pane.x + pane.width <= view.x + view.width &&
    pane.y < view.y + view.height && pane.y + pane.height > view.y
  return visible(first) && visible(second) && first.y + first.height + second.y === 2 * view.y + view.height
}

// Chromium can reuse the thumbnail and both layout images within one document.
async function recordImages(page: Page) {
  const session = await page.context().newCDPSession(page)
  await session.send("Network.setCacheDisabled", { cacheDisabled: true })
  const responses: Response[] = []
  page.on("response", (response) => {
    if (response.request().resourceType() === "image" && response.frame() === page.mainFrame()) responses.push(response)
  })
  return responses
}

const uniqueHash = (hashes: readonly string[]) => new Set(hashes).size === 1 ? hashes[0] : undefined

async function displayed(images: Locator, responses: readonly Response[], expected: readonly string[], label: string) {
  await expect(images).toHaveCount(expected.length)
  const sources = await images.evaluateAll((nodes) => Promise.all(nodes.map(async (node) => {
    if (!(node instanceof HTMLImageElement)) throw new Error("Expected an image")
    await node.decode()
    return node.currentSrc
  })))
  const actual = await Promise.all(sources.map(async (src) => {
    const matches = responses.filter((response) => response.url() === src)
    const hashes = await Promise.all(matches.map(async (response) => {
      expect(response.status(), src).toBe(200)
      return sha256(await response.body())
    }))
    return uniqueHash(hashes)
  }))
  expect(sameOrdered(actual, expected), `${label}: ${JSON.stringify({ actual, expected })}`).toBe(true)
}

const boxes = (page: Page) => page.locator(shots).evaluateAll((nodes) => nodes.map((node) => {
  const { x, y, width, height } = node.getBoundingClientRect()
  return { x, y, width, height }
}))

async function inBothLayouts(page: Page, responses: readonly Response[], expected: readonly string[]) {
  const views = page.getByRole("group", { name: "Nézet", exact: true })
  for (const [name, layout] of [["Egymás mellett", "side"], ["Egymás alatt", "stack"]] as const) {
    await views.getByRole("button", { name, exact: true }).click()
    expect(await rendered(page, async () => arranged(await boxes(page), layout), sameValue(true)), name).toBe(true)
    await displayed(page.locator(shots), responses, expected, name)
  }
}

/** Scroll the app container so that the boundary between the two stacked pictures is in the middle of its visible area. */
async function centerBoundary(page: Page) {
  return page.locator(shots).first().evaluate((first, selector) => {
    const second = document.querySelectorAll(selector)[1]
    let node = first.parentElement
    while (node && !(node.getAttribute("data-slot") === "scroll-area-viewport" && node.scrollHeight > node.clientHeight)) node = node.parentElement
    const [a, b] = [first.getBoundingClientRect(), second?.getBoundingClientRect()]
    if (!b) throw new Error("Missing second picture")
    if (!node) throw new Error("Missing scrolling app viewport")
    const { x, y, width, height } = node.getBoundingClientRect()
    node.scrollTop += (a.bottom + b.top) / 2 - (y + height / 2)
    return { x, y, width, height }
  }, shots)
}

export async function archivedHistory({ page, deskUrl }: { readonly page: Page; readonly deskUrl: string }) {
  const first = round(0)
  await page.clock.setFixedTime(new Date(queue.clock))
  const saved = await uploadReview(deskUrl, first.meta, first.files, history.uploadedAt[0])
  expect(saved.round).toBe(1)
  const reviewId = saved.reviewId

  await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`)
  await expectScreen(page, history.title)
  await setClock(deskUrl, history.decidedAt)
  const decision = await saveDecisionThroughPanel(page, { option: history.option, note: history.note, button: history.button })
  expect(decision).toMatchObject({ reviewId, outcome: "accepted", optionLabel: history.option, note: history.note })

  const second = round(1, reviewId)
  expect(uniqueHash([]), "missing response").toBeUndefined()
  expect(uniqueHash(first.hashes), "conflicting bodies for one URL").toBeUndefined()
  expect(new Set([...first.hashes, ...second.hashes]).size, "four distinct sources").toBe(4)
  expect(sameOrdered(first.hashes, first.hashes)).toBe(true)
  expect(sameOrdered(first.hashes.toReversed(), first.hashes), "swapped sources").toBe(false)
  expect(sameOrdered(second.hashes, first.hashes), "second round bytes in the archived view").toBe(false)
  expect(sameOrdered([first.hashes[0]], first.hashes), "a missing source").toBe(false)
  expect(sameOrdered([first.hashes[0], undefined], first.hashes), "an unloaded source").toBe(false)
  const side = [{ x: 0, y: 0, width: 100, height: 50 }, { x: 110, y: 0, width: 100, height: 50 }]
  const stack = [{ x: 0, y: 0, width: 100, height: 50 }, { x: 0, y: 60, width: 100, height: 50 }] as const
  const area = { x: 0, y: 0, width: 200, height: 110 }
  expect(arranged(side, "side") && arranged(stack, "stack")).toBe(true)
  expect(arranged(side, "stack") || arranged(stack, "side"), "a layout that was not chosen").toBe(false)
  expect(centered(stack, area)).toBe(true)
  expect(centered(stack, { ...area, y: 50, height: 10 }), "both pictures outside the container").toBe(false)
  expect(centered(stack.toReversed(), area), "panes in the wrong order").toBe(false)
  expect(centered([stack[0], { ...stack[1], height: 0 }], area), "an empty pane").toBe(false)
  expect(centered(stack, { ...area, y: 1 }), "off-center boundary").toBe(false)

  expect(await uploadReview(deskUrl, second.meta, second.files, history.uploadedAt[1])).toEqual({ reviewId, round: 2 })

  // The real Döntések list, the first decision, its sheet and its thumbnail.
  const loaded = await recordImages(page)
  await page.goto(`${deskUrl}/?screen=decisions`)
  await expectScreen(page, "Döntések")
  await waitForDecisionRows(page, [decision.id])
  const detail = await readDecisionDetail(deskUrl, decision.id)
  expect(detail.decision).toMatchObject({ id: decision.id, reviewId, outcome: "accepted", optionLabel: history.option, note: history.note })
  expect(detail.round.n).toBe(1)
  expect(detail.round.question).toBe(first.meta.question)
  await page.getByRole("button", { name: `${decision.id} részletei`, exact: true }).click()
  const sheet = page.getByRole("dialog", { name: "Döntés részletei" })
  for (const text of ["Elfogadva", history.option, history.note, history.title, first.meta.question]) {
    await expect(sheet.getByText(text, { exact: true }).first()).toBeVisible()
  }
  await expect(sheet.getByText(second.meta.question, { exact: true })).toHaveCount(0)
  const thumbnail = sheet.getByRole("img")
  await expect(thumbnail).toHaveCount(1)
  expect(await rendered(page, () => thumbnail.evaluate((node) => node instanceof HTMLImageElement ? node.naturalWidth : 0), sameValue(history.picture.width))).toBe(history.picture.width)
  await expect(thumbnail).toBeVisible()
  await displayed(thumbnail, loaded, first.hashes.slice(0, 1), "thumbnail")

  // The button's real route: the same item, its first round, both layouts.
  const [archive] = await Promise.all([
    page.waitForResponse(`${deskUrl}/api/decisions/${encodeURIComponent(decision.id)}`),
    sheet.getByRole("button", { name: "Tétel megnyitása", exact: true }).click(),
  ])
  const opened: unknown = await archive.json()
  expect(opened).toMatchObject({ decision: { id: decision.id, reviewId }, round: { n: 1, question: first.meta.question } })
  await expect(page.getByRole("tab", { name: "Körök (1)", exact: true })).toBeVisible()
  await expectScreen(page, history.title)
  await expect(page.getByText(first.meta.question, { exact: true })).toBeVisible()
  await expect(page.getByText(second.meta.question, { exact: true })).toHaveCount(0)
  await expect(page.getByText(history.note, { exact: true })).toBeVisible()
  await inBothLayouts(page, loaded, first.hashes)

  // decision-stacked.png: the stacked state, the boundary of the two pictures in the middle of the scroll container.
  await page.setViewportSize(history.viewport)
  expect(await rendered(page, async () => arranged(await boxes(page), "stack"), sameValue(true))).toBe(true)
  await page.evaluate(async () => { await document.fonts.ready })
  const view = await centerBoundary(page)
  expect(await rendered(page, async () => centered(await boxes(page), view), sameValue(true)), "both panes visible and centered").toBe(true)
  await displayed(page.locator(shots), loaded, first.hashes, "stacked capture")
  const panes = await boxes(page)
  expect(centered(panes, view)).toBe(true)
  expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
  const png = await page.screenshot({ path: stackedPng, ...parity.screenshot, fullPage: false })
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([history.viewport.width * scale, history.viewport.height * scale])
  const raster = pixels(png)
  const rgba = new Uint8Array(raster.data.buffer, raster.data.byteOffset, raster.data.byteLength)
  for (const [index, pane] of panes.entries()) {
    const x = Math.floor(2 * pane.x + pane.width)
    const y = Math.floor(Math.max(view.y, pane.y) + Math.min(view.y + view.height, pane.y + pane.height))
    const offset = (y * raster.width + x) * 4
    expect(Array.from(rgba.subarray(offset, offset + 3))).toEqual(history.rounds[0].colors[index])
  }
  await page.setViewportSize(queue.viewport)

  loaded.length = 0
  // The ordinary opening of the item, measured separately: the second question and both second-round sources.
  await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`)
  await expectScreen(page, history.title)
  await expect(page.getByText(second.meta.question, { exact: true })).toBeVisible()
  await expect(page.getByText(first.meta.question, { exact: true })).toHaveCount(0)
  await inBothLayouts(page, loaded, second.hashes)
}
