import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { htmlEvidence, parity, scale, scaleArgument } from "../config.ts"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { expect, type Frame, type Locator, type Page, type Response } from "@playwright/test"
import {
  firstDecision, firstRound, frameSources, historyKey, secondQuestion, secondRound, secondUploadAt, stackedScene,
  type FrameSource,
} from "../../../fixtures/prototype-parity/html-extension/history.ts"
import { seedDesk } from "../../../fixtures/prototype-parity/html-extension/uploads.ts"
import { scene } from "../../../goldens/prototype-parity/html-extension/scenes.ts"
import { sha256, uploadReview } from "../../app-routes/api.ts"
import { clickMenuLabel, expectScreen, saveDecisionThroughPanel } from "../../app-routes/reads.ts"
import { seededTest } from "../shared/service.ts"
import { settledFrames } from "./frames.ts"

const test = seededTest(seedDesk, queue.clock)
// An emulated scale of 2 over a native scale of 1 halves every iframe document (measured 385 in a 770 px frame).
test.use({
  viewport: stackedScene.viewport, colorScheme: scene.colorScheme,
  launchOptions: { args: [scaleArgument] },
})

const prototype = (key: string) =>
  new URL(`../../../../../docs/artifact/site/proto/index.html?review=${key}`, import.meta.url).href
const evidence = join(htmlEvidence, "decision-stacked.png")
const layoutItem = (page: Page, label: string) =>
  page.locator('[aria-label="A két oldal elrendezése"] [data-slot="toggle-group-item"]').filter({ hasText: label })

// apps/server/src/html/frame-document.ts puts one bootstrap element in front of a framed document's first node.
// Its script escapes every `</script`, so the element ends at the first `</script>` after its start.
const doctype = "<!doctype html>"
const bootstrap = "<script data-desk-frame "
function servedSource(body: Buffer) {
  const start = doctype.length
  if (body.indexOf(doctype + bootstrap) !== 0) throw new Error("Missing bootstrap after the cart doctype")
  const end = body.indexOf("</script>", start)
  if (end < 0 || body.indexOf(bootstrap, start + bootstrap.length) >= 0) throw new Error("Expected one frame bootstrap")
  return Buffer.concat([body.subarray(0, start), body.subarray(end + "</script>".length)])
}

function sourceProblems(actual: readonly FrameSource[], expected: readonly FrameSource[]) {
  const problems = actual.length === expected.length ? [] : [`${String(actual.length)} frames, expected ${String(expected.length)}`]
  expected.forEach((source, index) => {
    if (!isDeepStrictEqual(actual[index], source)) problems.push(`frame ${String(index)}: ${JSON.stringify(actual[index])}`)
  })
  return problems
}

// The navigation response of every pane frame, as the viewer received it.
function recordFrames(page: Page) {
  const loaded = new Map<Frame, Response>()
  page.on("response", (response) => {
    if (response.request().isNavigationRequest() && response.frame() !== page.mainFrame()) loaded.set(response.frame(), response)
  })
  return loaded
}

// The prototype cart bundle renders #summary in both states (docs/prototype/src/lib/sample-html.ts).
async function loadedSources(page: Page, loaded: ReadonlyMap<Frame, Response>, frames: number) {
  await expect(page.locator("iframe")).toHaveCount(frames)
  const sources: FrameSource[] = []
  const responseHashes: string[] = []
  for (const handle of await page.locator("iframe").elementHandles()) {
    const frame = await handle.contentFrame()
    if (!frame) throw new Error("Missing pane frame")
    await expect(frame.locator("#summary")).toBeVisible()
    const title = await handle.getAttribute("title")
    const response = loaded.get(frame)
    if (!response || title === null) throw new Error("A pane frame has no loaded response")
    expect(response.status()).toBe(200)
    expect(response.url()).toBe(frame.url())
    const body = await response.body()
    responseHashes.push(sha256(body))
    sources.push({ title, path: new URL(response.url()).pathname, hash: sha256(servedSource(body)) })
  }
  return { sources, responseHashes, widths: await settledFrames(page, "fit", frames) }
}

// Run117: the app's own scroll viewport is scrolled so that the gap between the two stacked frames sits in its middle.
async function centerBoundary(page: Page) {
  const view = page.locator('[data-slot="scroll-area-viewport"]').filter({ has: page.getByTestId("html-panes") }).last()
  const [upper, lower] = await Promise.all([0, 1].map(async (index) => page.locator("iframe").nth(index).boundingBox()))
  if (!upper || !lower) throw new Error("Missing pane frame box")
  const boundary = (upper.y + upper.height + lower.y) / 2
  await view.evaluate((element, y) => {
    element.scrollTop += y - (element.getBoundingClientRect().top + element.clientHeight / 2)
  }, boundary)
  return view
}

// Both states show their cart summary inside the visible part of the scroll viewport, the first one above the second.
async function stackedProblems(page: Page, view: Locator) {
  const box = await view.boundingBox()
  const frames = page.locator("iframe")
  const [upper, lower] = await Promise.all([0, 1].map(async (index) => frames.nth(index).boundingBox()))
  if (!box || !upper || !lower) throw new Error("Missing scroll viewport or pane frame box")
  const problems = lower.y >= upper.y + upper.height ? [] : ["the second state is not below the first"]
  for (const index of [0, 1]) {
    const summary = frames.nth(index).contentFrame().locator("#summary")
    const visible = await summary.evaluate((element) => new Promise<number>((resolve) => {
      const observer = new IntersectionObserver(([entry]) => { observer.disconnect(); resolve(entry?.intersectionRatio ?? 0) })
      observer.observe(element)
    }))
    if (visible !== 1) problems.push(`state ${String(index)} does not show the full summary in the scroll viewport`)
  }
  return { problems, view: box, upper, lower }
}

async function readSheet(page: Page, note: string) {
  await page.getByRole("row").filter({ hasText: note }).getByRole("button", { name: /részletei$/ }).click()
  const sheet = page.getByRole("dialog", { name: "Döntés részletei" })
  await expect(sheet).toBeVisible()
  const id = await sheet.locator("code").innerText()
  return { id, text: (await sheet.innerText()).replace(id, "{id}"), images: await sheet.getByRole("img").count() }
}

// The stored mark and the drawing state, read the same way in the prototype and in the product.
// The missing-extension reason settles 1500 ms after the capture bridge check starts, so it is awaited, not sampled.
async function readMarking(page: Page, note: string) {
  const row = page.getByRole("button").filter({ hasText: note })
  await expect(row).toHaveCount(1)
  const reason = page.getByText("A jelöléshez bővítmény kell", { exact: true })
  await expect(reason).toBeVisible()
  return {
    mark: { n: await row.locator('[data-slot="badge"]').innerText(), note: await row.innerText() },
    drawingDisabled: await page.getByRole("button", { name: "Jelölés rajzolása", exact: true }).isDisabled(),
    reason: await reason.innerText(),
  }
}

test("history: constructed faults are rejected by the source checks", () => {
  const source = Buffer.from("<!doctype html>\n<html><h1>Kosár</h1></html>")
  const framed = Buffer.from(
    `<!doctype html><script data-desk-frame data-frame-signal="t">x="<\\/script>"</script>\n<html><h1>Kosár</h1></html>`,
  )
  expect(sha256(servedSource(framed))).toBe(sha256(source))
  expect(() => servedSource(source)).toThrow()
  expect(() => servedSource(Buffer.concat([framed, framed]))).toThrow()

  const old = { title: "Régi", path: "/html/r/1/a/index.html", hash: "a1" }
  const next = { title: "Új", path: "/html/r/1/b/index.html", hash: sha256(source) }
  const first = [old, next]
  const changed = Buffer.from(framed.toString().replace("Kosár", "Kosár, második kör"))
  expect(sourceProblems([old, { ...next, hash: sha256(servedSource(changed)) }], first), "wrong bytes at the right URL")
    .not.toEqual([])
  expect(() => servedSource(Buffer.concat([Buffer.from(" "), framed]))).toThrow()
  expect(sourceProblems(first, first)).toEqual([])
  expect(sourceProblems([...first].reverse(), first), "swapped order").not.toEqual([])
  expect(sourceProblems([old, { title: "Új", path: "/html/r/2/b/index.html", hash: "b2" }], first), "second round")
    .not.toEqual([])
  expect(sourceProblems([old, { ...next, path: "/html/other/1/b/index.html" }], first), "other item")
    .not.toEqual([])
  expect(sourceProblems(first.slice(1), first), "missing frame").not.toEqual([])
  expect(sha256(framed), "a hash of the served body without stripping").not.toBe(sha256(source))
})

test("history: decision-stacked.png keeps the first round of the two-state HTML item", async ({ page, deskUrl, seed }) => {
  await page.clock.setFixedTime(new Date(scene.clock))
  await page.goto(prototype(historyKey))
  await expect(page.getByText("A jelöléshez bővítmény kell", { exact: true })).toBeVisible()

  const { snapshot, ids } = seed
  const sample = snapshot.reviews.find(({ id }) => id === historyKey)
  const reviewId = ids.get(historyKey)
  const markNote = sample?.markers[0]?.note
  if (!sample || !reviewId || !markNote) throw new Error(`Missing sample ${historyKey}`)

  const marking = await readMarking(page, markNote)
  await page.getByRole("radio", { name: new RegExp(firstDecision.option) }).click()
  await page.getByLabel("Megjegyzés vagy kért változtatás").fill(firstDecision.note)
  await page.getByRole("button", { name: firstDecision.button, exact: true }).click()
  await clickMenuLabel(page, "Döntések")
  const reference = await readSheet(page, firstDecision.note)

  const loaded = recordFrames(page)
  await page.goto(deskUrl)
  await page.locator(`#inbox-row-${reviewId}`).click()
  await page.keyboard.press("Enter")
  await expectScreen(page, sample.title)
  const decision = await saveDecisionThroughPanel(page, firstDecision)
  expect(decision).toMatchObject({ reviewId, optionLabel: firstDecision.option, note: firstDecision.note })
  const confirmation = page.locator('[data-slot="toast"]')
    .filter({ hasText: "Döntés rögzítve" })
    .filter({ hasText: decision.id })
  await confirmation.hover()
  await confirmation.getByRole("button", { name: "Close toast" }).click()
  await expect(confirmation).toHaveCount(0)
  const first = await firstRound(snapshot.reviews)
  const second = secondRound(first, reviewId)
  expect(await uploadReview(deskUrl, second.meta, second.files, secondUploadAt)).toEqual({ reviewId, round: 2 })
  const archived = frameSources(first, reviewId, 1)
  const current = frameSources(second, reviewId, 2)
  expect(new Set([...archived, ...current].map(({ hash }) => hash)).size, "four distinct sources").toBe(4)
  expect(second.meta.question).not.toBe(first.meta.question)

  await clickMenuLabel(page, "Döntések")
  await expectScreen(page, "Döntések")
  const sheet = await readSheet(page, firstDecision.note)
  expect(sheet.id).toBe(decision.id)
  const detail = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/decisions/${decision.id}`)
  await page.getByRole("button", { name: "Tétel megnyitása", exact: true }).click()
  expect((await detail).status()).toBe(200)
  await expectScreen(page, sample.title)
  await expect(page.getByText(first.meta.question, { exact: true })).toBeVisible()
  await expect(page.getByText(secondQuestion, { exact: true })).toHaveCount(0)
  await expect(page.getByText(firstDecision.note, { exact: true })).toBeVisible()
  await expect(page.getByTestId("html-panes")).toHaveAttribute("data-layout", "side")
  const side = await loadedSources(page, loaded, archived.length)
  const [left, right] = await page.locator("iframe").evaluateAll((frames) => frames.map((frame) => {
    const { left, right, top } = frame.getBoundingClientRect()
    return { left, right, top }
  }))
  if (!left || !right) throw new Error("Missing side-by-side pane")
  expect(right.left).toBeGreaterThanOrEqual(left.right)
  expect(right.top).toBe(left.top)
  const archivedMarking = await readMarking(page, markNote)
  await layoutItem(page, "Egymás alatt").click()
  await expect(page.getByTestId("html-panes")).toHaveAttribute("data-layout", "stack")
  const stacked = await loadedSources(page, loaded, archived.length)
  await page.mouse.move(0, 0)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
  await page.evaluate(async () => { await document.fonts.ready })
  const view = await centerBoundary(page)
  const geometry = await stackedProblems(page, view)
  expect(geometry.problems, "both stacked states in the picture").toEqual([])
  expect(geometry.lower.x).toBe(geometry.upper.x)
  expect(geometry.upper.y + geometry.upper.height + geometry.lower.y).toBe(2 * geometry.view.y + geometry.view.height)
  const png = await page.screenshot({ path: evidence, fullPage: false, ...parity.screenshot })
  expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
  await view.evaluate((element) => { element.scrollTop = 0 })
  const unscrolled = (await stackedProblems(page, view)).problems

  await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`)
  await expectScreen(page, sample.title)
  await expect(page.getByText(secondQuestion, { exact: true })).toBeVisible()
  await expect(page.getByText(first.meta.question, { exact: true })).toHaveCount(0)
  const latest = await loadedSources(page, loaded, archived.length)

  console.log("history", JSON.stringify({ reference, sheet, marking, archivedMarking, side, stacked, latest, geometry, unscrolled }))
  expect({ ...sheet, id: reference.id }).toEqual(reference)
  expect(reference.images, "the prototype shows no HTML thumbnail").toBe(0)
  expect(archivedMarking).toEqual(marking)
  expect(marking.mark.n).toBe(String(sample.markers[0]?.n))
  expect(marking.mark.note).toContain(markNote)
  expect(marking.drawingDisabled).toBe(true)
  expect(sourceProblems(side.sources, archived), "side by side").toEqual([])
  expect(sourceProblems(stacked.sources, archived), "stacked").toEqual([])
  expect(sourceProblems(latest.sources, current), "current review").toEqual([])
  expect(unscrolled, "the unscrolled viewer hides the second state").toEqual(["state 1 does not show the full summary in the scroll viewport"])
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([stackedScene.png.width, stackedScene.png.height])
})
