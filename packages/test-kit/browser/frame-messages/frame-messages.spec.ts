import { Schema } from "effect"
import { MARK_ID_LIMIT, MARK_SELECTOR_LIMIT, MARK_TEXT_LIMIT } from "@easter-review-desk/extension-messages/mark-limits"
import webSettings from "@easter-review-desk/review-state/config.json" with { type: "json" }
import { rendered, matches as sameValue, contains } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { config, viewport } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"
import { expect, type Locator, type Page } from "@playwright/test"
import { pane, test } from "./fixture.ts"
import { commit, deskReady, markNumbers, observeFrames, redrawCount, releaseWidthReport, sendFrameMessage } from "./instrumentation.ts"

const { messages: { maxIds, minWidthPx, maxWidthPx } } = Schema.decodeUnknownSync(Schema.Struct({
  messages: Schema.Struct({ maxIds: Schema.Natural, minWidthPx: Schema.Int, maxWidthPx: Schema.Int }),
}))(webSettings)

const evidence = fileURLToPath(new URL(config.evidenceDirectory, import.meta.url))
test.use({ viewport, deviceScaleFactor: config.deviceScaleFactor, colorScheme: config.colorScheme })

async function screenshot(page: Page, name: string) {
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: join(evidence, name), scale: defaults.rendering.cssScale })
}

async function signal(page: Page, side: "a" | "b", options?: { path?: string; after?: number }) {
  const { path, after = 0 } = options ?? {}
  const matches = (ready: { path: string }, index: number) =>
    index >= after && (path === undefined || ready.path === path)
  expect(await rendered(page, async () => (await deskReady(page, side)).some(matches), sameValue(true))).toBe(true)
  const ready = (await deskReady(page, side)).filter(matches).at(-1)
  if (!ready) throw new Error("Missing frame ready")
  return ready.secret
}

async function sentMarks(document: Locator) {
  return document.evaluate((element) => element.ownerDocument.defaultView?.frameTrace?.messages
    .filter((message) => typeof message === "object" && message !== null &&
      "desk" in message && message.desk === "marks") ?? [])
}

async function expectCapturePicture(page: Page) {
  const picture = page.locator("form").getByRole("img", { name: "A megjelölt HTML-oldal" })
  expect(await rendered(picture, () => picture.evaluate((element) =>
    element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0), sameValue(true))).toBe(true)
}

async function reveals(document: Locator) {
  return document.evaluate((element) => element.ownerDocument.defaultView?.frameTrace?.messages
    .filter((message) => typeof message === "object" && message !== null &&
      "desk" in message && message.desk === "reveal") ?? [])
}

async function outlineMatches(document: Locator, badge: string, selector: string) {
  return document.evaluate((element, args) => {
    const doc = element.ownerDocument
    const layer = doc.defaultView?.frameTrace?.layer
    const box = Array.from(layer?.querySelectorAll("div") ?? [])
      .find((node) => node.querySelector("span")?.textContent === args.badge)
    const target = doc.querySelector(args.selector)
    const scroller = doc.querySelector("#scroller")
    if (!(box instanceof HTMLElement) || !target || !scroller) return false
    const rect = box.getBoundingClientRect()
    const area = target.getBoundingClientRect()
    const clip = scroller.getBoundingClientRect()
    const left = Math.max(area.left + area.width * 0.1, clip.left)
    const top = Math.max(area.top + area.height * 0.1, clip.top)
    const right = Math.min(area.left + area.width * 0.85, clip.right)
    const bottom = Math.min(area.top + area.height * 0.8, clip.bottom)
    return Math.abs(rect.left - left) < args.tolerance && Math.abs(rect.top - top) < args.tolerance &&
      Math.abs(rect.width - (right - left)) < args.tolerance && Math.abs(rect.height - (bottom - top)) < args.tolerance
  }, { badge, selector, tolerance: config.rectangleTolerancePx })
}

test("keeps numbered marks and lists on their own pane and package page, and opens the original picture", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const a = pane(page, "a")
  const b = pane(page, "b")
  const aDoc = a.frame.locator("html")
  const bDoc = b.frame.locator("html")
  await expect(a.iframe).toHaveAttribute("sandbox", "allow-scripts allow-same-site-none-cookies")
  await expect(b.iframe).toHaveAttribute("sandbox", "allow-scripts allow-same-site-none-cookies")
  await expect(a.iframe).toHaveAttribute("src", fixture.bundleUrl("old/index.html"))
  await expect(b.iframe).toHaveAttribute("src", fixture.bundleUrl("new/index.html"))
  await expect(a.frame.getByRole("heading", { name: "Régi kosár" })).toBeVisible()
  await expect(a.frame.locator("desk-marks-layer")).toHaveCount(1)
  expect(await rendered(page, () => page.evaluate(() => window.deskTrace?.map(({ side, data }) => [
    side, typeof data === "object" && data !== null && "desk" in data ? data.desk : null,
  ])), values => values?.some(([side, kind]) => side === "a" && kind === "ready") === true)).toContainEqual(["a", "ready"])
  expect(await rendered(aDoc, () => aDoc.evaluate((element) => element.ownerDocument.defaultView?.frameTrace?.messages
    .map((data) => typeof data === "object" && data !== null && "desk" in data ? data.desk : null)), contains("marks"))).toContain("marks")
  expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue(["1"]))).toEqual(["1"])
  expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue(["2"]))).toEqual(["2"])
  await expect(a.rows).toHaveCount(1)
  await expect(b.rows).toHaveCount(1)
  await expect(a.rows).toContainText("Régi kosár")
  await expect(b.rows).toContainText("Új kosár")
  await expect(b.rows.getByText("390 px szélességen készült")).toBeVisible()
  for (const [side, document] of [["a", aDoc], ["b", bDoc]] as const) {
    const ready = (await deskReady(page, side)).at(-1)
    if (!ready) throw new Error("Missing frame ready")
    await expect(document).toHaveAttribute("data-reply-signal", ready.token)
    await document.evaluate(() => {
      for (const data of [null, { desk: "marks", token: 42 }, { desk: "mode", token: "other" }]) {
        window.dispatchEvent(new MessageEvent("message", { source: parent, data }))
      }
    })
    expect(await document.getAttribute("data-reply-signal")).toBe(ready.token)
    expect(ready.token).not.toBe(ready.secret)
  }
  await screenshot(page, "frame-markers.png")
  const originalSignal = await signal(page, "a")
  await a.frame.getByRole("link", { name: "Részletek" }).click()
  expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue(["3"]))).toEqual(["3"])
  await expect(a.rows).toContainText("Kosár részletei")
  const detailsSignal = await signal(page, "a")
  expect(detailsSignal).not.toBe(originalSignal)
  expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue(["2"]))).toEqual(["2"])
  const beforeReturn = (await deskReady(page, "a")).length
  await a.frame.getByRole("button", { name: "Vissza a kosárba" }).click()
  expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue(["1"]))).toEqual(["1"])
  await expect(a.rows).toContainText("Régi kosár")
  const returnedSignal = await signal(page, "a", { path: "old/index.html", after: beforeReturn })
  expect(returnedSignal).not.toBe(originalSignal)
  expect(returnedSignal).not.toBe(detailsSignal)
  let sequence = 0
  await sendFrameMessage(page, aDoc, { desk: "status", token: returnedSignal, width: minWidthPx, found: [] }, ++sequence)
  await commit(page)
  await expect(a.rows.getByText("Most nem látszik")).toBeVisible()
  await sendFrameMessage(page, aDoc, { desk: "status", token: returnedSignal, width: 390, found: ["agent-1-1"] }, ++sequence)
  await commit(page)
  await expect(a.rows.getByText("Most nem látszik")).toHaveCount(0)
  await expect(a.rows.getByText("390 px szélességen készült")).toHaveCount(0)
  await sendFrameMessage(page, aDoc, { desk: "status", token: originalSignal, width: minWidthPx, found: [] }, ++sequence)
  await commit(page)
  await expect(a.rows.getByText("Most nem látszik")).toHaveCount(0)
  await expect(a.rows.getByText("390 px szélességen készült")).toHaveCount(0)

  await b.rows.getByRole("button", { name: /Új kosár/ }).click()
  await expect(b.iframe).toHaveCSS("width", "390px")
  await expect(b.rows.getByText("390 px szélességen készült")).toHaveCount(0)
  const beforeEdit = await redrawCount(bDoc)
  await b.frame.locator("#target").evaluate((element) => { element.textContent = "Módosult elemszöveg" })
  expect(await rendered(bDoc, () => redrawCount(bDoc), value => value > beforeEdit)).toBeGreaterThan(beforeEdit)
  expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue(["2"]))).toEqual(["2"])
  expect(await rendered(bDoc, () => outlineMatches(bDoc, "2", "#target"), sameValue(true))).toBe(true)
  await expect(b.rows).toContainText("Eredeti elemszöveg")
  const beforeScroll = await redrawCount(bDoc)
  await b.frame.locator("#scroller").evaluate((element) => { element.scrollTop = element.scrollHeight })
  expect(await rendered(bDoc, () => redrawCount(bDoc), value => value > beforeScroll)).toBeGreaterThan(beforeScroll)
  expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue([]))).toEqual([])
  await sendFrameMessage(page, bDoc, { desk: "ready", token: await signal(page, "b") }, ++sequence)
  await commit(page)
  await expect(b.rows.getByText("Most nem látszik")).toHaveCount(0)
  await b.frame.locator("#target").evaluate((element) => { element.remove() })
  await expect(b.rows.getByText("Most nem látszik")).toBeVisible()
  const pictureButton = b.rows.getByRole("button", { name: "2. jelölés képe", exact: true })
  await expect(pictureButton.getByText("Kép", { exact: true })).toBeVisible()
  await pictureButton.click()
  const picture = page.getByRole("dialog").getByRole("img", { name: "A megjelölt HTML-oldal" })
  await expect(picture).toBeVisible()
  await expect(picture).toHaveAttribute("src", `data:image/png;base64,${fixture.original}`)
  expect(await rendered(picture, () => picture.evaluate((element) =>
    element instanceof HTMLImageElement && element.complete && element.naturalWidth), sameValue(18))).toBe(18)
})

test("focuses the first frame and shows the drawing hint when drawing starts, cancels with untargeted Escape", async ({ page, fixture }) => {
  await fixture.open()
  const frames = page.getByTestId("html-panes").locator("iframe")
  await expect(frames).toHaveCount(2)
  const first = frames.first()
  const document = first.contentFrame().locator("html")
  const toggle = page.getByRole("button", { name: "Jelölés rajzolása" })
  const hint = page.getByText("Kattints egy elemre, vagy húzz keretet a területre. Az Escape kilép.", { exact: true })
  await expect(hint).toHaveCount(0)

  await toggle.click()
  await expect(first).toBeFocused()
  await expect(document).toHaveCSS("touch-action", "none")
  await expect(hint).toBeVisible()
  await page.keyboard.press("Escape")

  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await expect(toggle).toBeFocused()
  await expect(document).not.toHaveCSS("touch-action", "none")
  await expect(hint).toHaveCount(0)
})

test("cancels drawing from the width control before Escape can leave the review", async ({ page, fixture }) => {
  await fixture.open()
  const toggle = page.getByRole("button", { name: "Jelölés rajzolása" })
  const width = page.getByRole("button", { name: "390 px", exact: true })

  await toggle.click()
  await width.click()
  await expect(width).toBeFocused()
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("Escape")

  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await expect(toggle).toBeFocused()
  await expect(page.getByTestId("html-viewer")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-screen")).toHaveText("inbox")
  await expect(page.getByTestId("html-viewer")).toHaveCount(0)
})

test("separates marks on a shared page and locks only width changes during a draft", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open("shared")
  const a = pane(page, "a")
  const b = pane(page, "b")
  for (const [view, number, note] of [[a, "1", "Régi kosár"], [b, "2", "Új kosár"]] as const) {
    await expect(view.iframe).toHaveAttribute("src", fixture.bundleUrl("old/index.html"))
    const document = view.frame.locator("html")
    expect(await rendered(document, () => sentMarks(document), messages => messages.length === 1)).toEqual([expect.objectContaining({
      marks: [expect.objectContaining({ id: "agent-1-" + number })],
    })])
    expect(await rendered(document, () => markNumbers(document), sameValue([number]))).toEqual([number])
    await expect(view.rows).toHaveCount(1)
    await expect(view.rows).toContainText(note)
    await expect(view.rows.getByText(number, { exact: true })).toBeVisible()
  }
  const change = a.rows.getByRole("button", { name: /Régi kosár/ })
  const keep = b.rows.getByRole("button", { name: /Új kosár/ })
  const width = page.getByRole("button", { name: "390 px", exact: true })
  await page.getByRole("button", { name: "550 px", exact: true }).click()
  await expect(a.iframe).toHaveCSS("width", "550px")
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  const target = a.frame.locator("#target")
  await expect(a.frame.locator("html")).toHaveCSS("touch-action", "none")
  await target.click()
  const output = page.getByTestId("received-draft")
  await expect(output).toContainText('"desk":"draft"')
  await expect(width).toBeDisabled()
  await expect(change).toBeDisabled()
  await expect(keep).toBeEnabled()
  await cancelCapturedDraft(page, target)
  await expect(output).toHaveText("null")
  await expect(width).toBeEnabled()
  await expect(change).toBeEnabled()
  await keep.click()
  await expect(keep).toHaveAttribute("aria-current", "true")
  expect(await rendered(b.frame.locator("html"), () => reveals(b.frame.locator("html")), sameValue([{ desk: "reveal", id: "agent-1-2" }]))).toEqual([{ desk: "reveal", id: "agent-1-2" }])
  await expect(b.iframe).toHaveCSS("width", "550px")
  await change.click()
  await expect(a.iframe).toHaveCSS("width", "390px")
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await expect(a.frame.locator("html")).toHaveCSS("touch-action", "none")
  await target.click()
  await expect(output).toContainText('"desk":"draft"')
  await expect(change).toBeEnabled()
})

const rect = { x: 0.25, y: 0.75, w: 0.5, h: 1 }
const anchor = { selector: "#target", text: "Érvényes szöveg" }

test("restores the saved overlay once when Escape precedes draft delivery", async ({ page, fixture }) => {
  await observeFrames(page)
  const before = await fixture.state()
  await fixture.open()
  const { frame } = pane(page, "b")
  const doc = frame.locator("html")
  const toggle = page.getByRole("button", { name: "Jelölés rajzolása" })
  expect(await rendered(doc, () => markNumbers(doc), sameValue(["2"]))).toEqual(["2"])
  const initial = await sentMarks(doc)
  expect(initial).toHaveLength(1)
  await toggle.click()
  await expect(doc).toHaveCSS("touch-action", "none")
  // Hold the presentation that the engine waits for through Escape.
  await doc.evaluate(() => {
    const released = new Promise((resolve) => { document.documentElement.addEventListener("fixture-present", resolve, { once: true }) })
    window.PerformanceObserver = class extends PerformanceObserver {
      constructor(callback: PerformanceObserverCallback) {
        super((...report) => { void released.then(() => { callback(...report) }) })
      }
    }
  })
  const target = frame.locator("#target")
  await target.click()
  const opacity = () => doc.evaluate(() => {
    const host = window.frameTrace?.layer?.host
    return host instanceof HTMLElement ? host.style.opacity : null
  })
  expect(await opacity()).toBe("0")
  await target.press("Escape")
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  expect(await draftCount(page)).toBe(0)
  await doc.dispatchEvent("fixture-present")
  expect(await rendered(page, () => draftCount(page), sameValue(1))).toBe(1)
  await commit(page)
  expect(await rendered(doc, () => sentMarks(doc), sameValue([...initial, ...initial]))).toEqual([...initial, ...initial])
  expect(await opacity()).toBe("")
  await expect(toggle).toBeFocused()
  await expect(page.getByTestId("received-draft")).toHaveText("null")
  await expect(page.getByRole("button", { name: "390 px", exact: true })).toBeEnabled()
  expect(await fixture.state()).toEqual(before)
  expect(fixture.writes).toEqual([])
})

test("stops drawing on a decided review and keeps saved marks readable", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const { frame, rows } = pane(page, "b")
  const doc = frame.locator("html")
  const toggle = page.getByRole("button", { name: "Jelölés rajzolása" })
  expect(await rendered(doc, () => markNumbers(doc), sameValue(["2"]))).toEqual(["2"])
  await toggle.click()
  await expect(doc).toHaveCSS("touch-action", "none")
  await fixture.decide()
  await expect(toggle).toBeDisabled()
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await expect(doc).toHaveCSS("touch-action", "auto")
  await expect(rows).toContainText("Új kosár")
  expect(await markNumbers(doc)).toEqual(["2"])
  expect(fixture.writes).toEqual([])
})

async function cancelCapturedDraft(page: Page, target: Locator) {
  // Receiving a draft precedes the capture commit, which moves focus to the note.
  await expect(page.getByRole("textbox", { name: "Mit látsz itt?" })).toBeFocused()
  await target.focus()
  await expect(target).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: "Jelölés rajzolása" })).toBeFocused()
}

async function openHtmlDraft(page: Page) {
  const { frame } = pane(page, "b")
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await expect(frame.locator("html")).toHaveCSS("touch-action", "none")
  await frame.locator("#target").click()
  await expect(page.getByTestId("received-draft")).toContainText('"desk":"draft"')
}

test("locks all HTML review decision actions until the mark is canceled", async ({ page, fixture }) => {
  await fixture.open()
  const before = await fixture.state()
  const decisions = ["Elfogadom", "Elfogadom változtatással", "Egyik sem jó"]
    .map((name) => page.getByRole("button", { name, exact: true }))
  await page.getByRole("textbox", { name: "Megjegyzés vagy kért változtatás" }).fill("Decision note")
  for (const decision of decisions) await expect(decision).toBeEnabled()

  await openHtmlDraft(page)
  for (const decision of decisions) await expect(decision).toBeDisabled()

  await cancelCapturedDraft(page, pane(page, "b").frame.locator("#target"))
  await expect(page.getByTestId("received-draft")).toHaveText("null")
  for (const decision of decisions) await expect(decision).toBeEnabled()
  expect(await fixture.state()).toEqual(before)
  expect(fixture.writes).toEqual([])
})

test("stays with the HTML draft or discards it when opening another review", async ({ page, fixture }) => {
  const nextEntry = await fixture.upload("review")
  const before = await fixture.state()
  await fixture.open()
  const { iframe } = pane(page, "a")
  const next = page.getByRole("button", { name: "Következő váró" })
  const question = page.getByRole("alertdialog", { name: "Eldobod a félkész megjegyzést?" })
  const received = page.getByTestId("received-draft")
  const width = page.getByRole("button", { name: "390 px", exact: true })
  const firstEntry = fixture.bundleUrl("old/index.html")
  await expect(iframe).toHaveAttribute("src", firstEntry)
  await openHtmlDraft(page)
  const draft = await received.textContent()

  await next.click()
  await expect(question).toBeVisible()
  await question.getByRole("button", { name: "Maradok" }).click()
  await expect(question).toBeHidden()
  await expect(iframe).toHaveAttribute("src", firstEntry)
  expect(await received.textContent()).toBe(draft)
  await expect(width).toBeDisabled()

  await next.click()
  await expect(question).toBeVisible()
  await question.getByRole("button", { name: "Eldobom" }).click()
  await expect(iframe).toHaveAttribute("src", nextEntry)
  await expect(width).toBeEnabled()
  expect(await fixture.state()).toEqual(before)
  expect(fixture.writes).toEqual([])
})

test("drops the open HTML draft when the review leaves waiting-user live", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const before = await fixture.state()
  const { frame, iframe, rows } = pane(page, "b")
  const doc = frame.locator("html")
  const toggle = page.getByRole("button", { name: "Jelölés rajzolása" })
  const width = page.getByRole("button", { name: "390 px", exact: true })
  await openHtmlDraft(page)
  await expect(width).toBeDisabled()

  await fixture.decide()
  await expect(toggle).toBeDisabled()
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await expect(doc).toHaveCSS("touch-action", "auto")
  await expect(width).toBeEnabled()
  await expect(page.getByTestId("received-draft")).toHaveText("null")
  await width.click()
  await expect(iframe).toHaveCSS("width", "390px")
  await expect(rows).toContainText("Új kosár")
  expect(await rendered(doc, () => markNumbers(doc), sameValue(["2"]))).toEqual(["2"])

  const drafts = await draftCount(page)
  await frame.locator("#target").click()
  await finishGesture(page, doc)
  expect(await draftCount(page)).toBe(drafts)
  expect(await fixture.state()).toEqual(before)
  expect(fixture.writes).toEqual([])
})

test("applies the largest frame status and clears its badge on the next report", async ({ page, fixture }) => {
  // Draft capture resizes the frame. Control the status stream independently of those redraws.
  await observeFrames(page, "manual")
  const before = await fixture.state()
  await fixture.open()
  const b = pane(page, "b")
  const document = b.frame.locator("html")
  const token = await signal(page, "b")
  expect(await rendered(document, () => markNumbers(document), sameValue(["2"]))).toEqual(["2"])
  const badge = b.rows.getByText("Most nem látszik")
  const status = { desk: "status", token }
  const found = Array.from({ length: maxIds }, () => "i".repeat(MARK_ID_LIMIT))
  await sendFrameMessage(page, document, { ...status, width: maxWidthPx, found }, 1)
  await expect(badge).toBeVisible()
  const width = await document.evaluate((element) => element.ownerDocument.defaultView?.innerWidth)
  const visible = { ...status, width, found: ["agent-1-2"] }
  let sequence = 1
  for (const invalid of [
    { ...visible, width: minWidthPx - 1 },
    { ...visible, width: maxWidthPx + 1 },
    { ...visible, found: [...found, ...visible.found] },
    { ...visible, found: [...visible.found, "i".repeat(MARK_ID_LIMIT + 1)] },
  ]) {
    await sendFrameMessage(page, document, invalid, ++sequence)
    await commit(page)
    await expect(badge).toBeVisible()
  }
  await sendFrameMessage(page, document, visible, ++sequence)
  await expect(badge).toHaveCount(0)
  await expect(b.rows).toHaveCount(1)
  expect(await fixture.state()).toEqual(before)
  expect(fixture.writes).toEqual([])
})

interface DraftFixture {
  open(): Promise<void>
  state(): Promise<unknown>
  readonly writes: readonly string[]
}

async function startDrawing(page: Page, fixture: DraftFixture) {
  await observeFrames(page)
  const before = await fixture.state()
  await fixture.open()
  const a = pane(page, "a")
  const b = pane(page, "b")
  const aDoc = a.frame.locator("html")
  const bDoc = b.frame.locator("html")
  expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue(["1"]))).toEqual(["1"])
  expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue(["2"]))).toEqual(["2"])
  const token = await signal(page, "b")
  const draft = { desk: "draft", token, width: 390, anchor, view: rect, ...rect }
  const status = { desk: "status", token, width: 390, found: ["agent-1-2"] }
  const output = page.getByTestId("received-draft")
  const saved = page.getByRole("list", { name: "Jelölések" })
  await expect(output).toHaveText("null")
  await expect(a.rows).toHaveCount(1)
  await expect(b.rows).toHaveCount(1)
  await commit(page)
  const originalList = await saved.innerText()
  let sequence = 0
  const check = async (message: Record<string, unknown>, expected: string, document = bDoc) => {
    await sendFrameMessage(page, document, message, ++sequence)
    const marker = await commit(page)
    const observed = await output.evaluate((element) => ({
      commit: element.getAttribute("data-commit"), draft: element.textContent,
    }))
    expect(observed).toEqual({ commit: marker, draft: expected })
    expect(await saved.innerText()).toBe(originalList)
    expect(await fixture.state()).toEqual(before)
    expect(fixture.writes).toEqual([])
  }
  const invalid = [
    { ...draft, token: "0".repeat(32) },
    { ...draft, anchor: { ...anchor, selector: "x".repeat(MARK_SELECTOR_LIMIT + 1) } },
    { ...status, found: Array.from({ length: maxIds + 1 }, () => "id") },
    { ...status, width: maxWidthPx + 1, found: [] },
  ]
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await expect(bDoc).toHaveCSS("touch-action", "none")
  return { aDoc, bDoc, b, draft, invalid, check, output }
}

test("rejects wrong-pane and invalid messages before a draft exists", async ({ page, fixture }) => {
  const { aDoc, bDoc, draft, invalid, check } = await startDrawing(page, fixture)
  await check(draft, "null", aDoc)
  for (const message of invalid) await check(message, "null")
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await expect(bDoc).toHaveCSS("touch-action", "auto")
  await screenshot(page, "rejected-frame-state.png")
})

async function openTemporaryDraft(page: Page, fixture: DraftFixture) {
  const { b, draft, invalid, check, output } = await startDrawing(page, fixture)
  const firstText = "".padEnd(MARK_TEXT_LIMIT, "sz")
  const longAnchor = { text: firstText + " további szöveg", selector: "x".repeat(MARK_SELECTOR_LIMIT) }
  const message = { ...draft, width: maxWidthPx, anchor: longAnchor }
  const expectedDraft = (fields: object) => JSON.stringify({
    sideId: "b", htmlPage: "new/index.html",
    mark: { desk: "draft", width: maxWidthPx, anchor: { selector: longAnchor.selector, text: firstText },
      ...rect, view: rect, ...fields },
  })
  const expected = expectedDraft({})
  await check(message, expected)
  await expect(output).toHaveText(expected)
  return { b, draft, message, invalid, check, expected, expectedDraft }
}

test("keeps a maximum-width draft temporary and truncates its anchor text", async ({ page, fixture }) => {
  await openTemporaryDraft(page, fixture)
  await expectCapturePicture(page)
})

test("preserves the current draft on invalid draft and status messages", async ({ page, fixture }) => {
  const { invalid, check, expected } = await openTemporaryDraft(page, fixture)
  for (const message of invalid) await check(message, expected)
})

test("preserves the current draft on missing tokens and unexpected message types", async ({ page, fixture }) => {
  const { draft, check, expected } = await openTemporaryDraft(page, fixture)
  const missingSignal = { ...draft }
  Reflect.deleteProperty(missingSignal, "token")
  await check(missingSignal, expected)
  await check({ ...draft, desk: "unknown" }, expected)
  await check({ desk: "ready", token: draft.token }, expected)
})

test("preserves the current draft when anchor text is missing or non-text", async ({ page, fixture }) => {
  const { draft, check, expected } = await openTemporaryDraft(page, fixture)
  await check({ ...draft, anchor: { selector: anchor.selector } }, expected)
  await check({ ...draft, anchor: { ...anchor, text: 17 } }, expected)
})

for (const field of ["x", "y", "w", "h"]) {
  test(`rejects missing and non-finite ${field} in the draft and its view`, async ({ page, fixture }) => {
    const { draft, check, expected } = await openTemporaryDraft(page, fixture)
    const outer = { ...draft }
    const view = { ...rect }
    Reflect.deleteProperty(outer, field)
    Reflect.deleteProperty(view, field)
    await check(outer, expected)
    await check({ ...draft, view }, expected)
    for (const value of [NaN, Infinity]) {
      await check({ ...draft, [field]: value }, expected)
      await check({ ...draft, view: { ...rect, [field]: value } }, expected)
    }
  })
}

for (const field of ["w", "h"]) {
  test(`clamps ${field} in the temporary draft and its view without saving`, async ({ page, fixture }) => {
    const { b, message, check, expectedDraft } = await openTemporaryDraft(page, fixture)
    for (const [value, clamped] of [[-0.25, 0], [1.25, 1]]) {
      await expectCapturePicture(page)
      await b.iframe.scrollIntoViewIfNeeded()
      await check({ ...message, [field]: value }, expectedDraft({ [field]: clamped }))
      await expectCapturePicture(page)
      await b.iframe.scrollIntoViewIfNeeded()
      await check({ ...message, view: { ...rect, [field]: value } }, expectedDraft({ view: { ...rect, [field]: clamped } }))
    }
  })
}

test("cancels the temporary draft and keeps focus on repeated cancellation", async ({ page, fixture }) => {
  const { draft: { token }, check } = await openTemporaryDraft(page, fixture)
  await check({ desk: "draft-cancel", token }, "null")
  const width = page.getByRole("button", { name: "390 px", exact: true })
  await width.focus()
  await check({ desk: "draft-cancel", token }, "null")
  await expect(width).toBeFocused()
})

test("answers a frame probe only when the browser itself delivered it", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const aDoc = pane(page, "a").frame.locator("html")
  expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue(["1"]))).toEqual(["1"])
  const challenge = "f".repeat(32)
  const before = await deskReady(page, "a")
  await aDoc.evaluate((element, forged) => {
    const frame = element.ownerDocument.defaultView
    const deskOrigin = frame?.frameTrace?.sender
    if (!frame || !deskOrigin) throw new Error("Missing frame response")
    frame.dispatchEvent(new MessageEvent("message", {
      data: { desk: "frame-probe", challenge: forged }, origin: deskOrigin, source: frame.parent,
    }))
  }, challenge)
  // A message sent after the forged event reaches the desk after any answer to it.
  await sendFrameMessage(page, aDoc, { desk: "marker" }, 1)
  expect(await page.evaluate((forged) => window.deskTrace?.some(({ data }) =>
    typeof data === "object" && data !== null && "token" in data && data.token === forged), challenge)).toBe(false)
  expect(await deskReady(page, "a")).toEqual(before)
})

async function forgedReady(page: Page, challenge: string) {
  return page.evaluate((forged) => window.deskTrace?.some(({ data }) =>
    typeof data === "object" && data !== null && "token" in data && data.token === forged) ?? false, challenge)
}

async function deliverForgedProbe(page: Page, aDoc: Locator, challenge: string, post: () => Promise<void>) {
  await aDoc.evaluate((element, forged) => {
    const root = element.ownerDocument.documentElement
    element.ownerDocument.defaultView?.addEventListener("message", (event: MessageEvent<unknown>) => {
      const { data } = event
      if (typeof data === "object" && data !== null && "challenge" in data && data.challenge === forged) {
        root.dataset.forgedOrigin = event.origin
      }
    })
  }, challenge)
  await post()
  // The frame either rejected the probe, which then reaches the listener above, or answered it.
  expect(await rendered(aDoc, async () => await forgedReady(page, challenge) ||
    await aDoc.evaluate((element) => element.ownerDocument.documentElement.dataset.forgedOrigin !== undefined), sameValue(true))).toBe(true)
  // A message sent after the probe reaches the desk after any answer to it.
  await sendFrameMessage(page, aDoc, { desk: "marker" }, 1)
}

const forgedOrigin = (aDoc: Locator) =>
  aDoc.evaluate((element) => element.ownerDocument.documentElement.dataset.forgedOrigin)

test("answers no frame probe from a desk-origin window other than the desk", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const aDoc = pane(page, "a").frame.locator("html")
  expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue(["1"]))).toEqual(["1"])
  const challenge = "e".repeat(32)
  const before = await deskReady(page, "a")
  await deliverForgedProbe(page, aDoc, challenge, () => page.evaluate((forged) => {
    const target = document.querySelector<HTMLIFrameElement>('[data-html-pane="a"] iframe')?.contentWindow
    const helper = document.body.appendChild(document.createElement("iframe")).contentWindow
    const make: unknown = helper ? Reflect.get(helper, "Function") : undefined
    if (!target || typeof make !== "function") throw new Error("Missing frame windows")
    // A function of the helper's realm makes the helper window the event source.
    const send: unknown = Reflect.construct(make, ["target", "message", "target.postMessage(message, '*')"])
    if (typeof send !== "function") throw new Error("Missing helper function")
    Reflect.apply(send, undefined, [target, { desk: "frame-probe", challenge: forged }])
  }, challenge))
  expect(await forgedOrigin(aDoc)).toBe(new URL(page.url()).origin)
  expect(await forgedReady(page, challenge)).toBe(false)
  expect(await deskReady(page, "a")).toEqual(before)
})

test("answers no frame probe from another origin", async ({ page, fixture }) => {
  await observeFrames(page)
  await page.route("https://x.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>x</title>" }))
  await fixture.open()
  const aDoc = pane(page, "a").frame.locator("html")
  expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue(["1"]))).toEqual(["1"])
  const challenge = "d".repeat(32)
  const before = await deskReady(page, "a")
  await deliverForgedProbe(page, aDoc, challenge, async () => {
    await page.evaluate(() => new Promise<void>((resolve) => {
      const helper = document.body.appendChild(document.createElement("iframe"))
      helper.addEventListener("load", () => { resolve() }, { once: true })
      helper.src = "https://x.test/"
    }))
    const foreign = page.frame({ url: "https://x.test/" })
    if (!foreign) throw new Error("Missing foreign frame")
    await foreign.evaluate((forged) => {
      for (let index = 0; index < parent.frames.length; index += 1) {
        const frame = parent.frames[index]
        if (frame && frame !== window) frame.postMessage({ desk: "frame-probe", challenge: forged }, "*")
      }
    }, challenge)
  })
  expect(await forgedOrigin(aDoc)).toBe("https://x.test")
  expect(await forgedReady(page, challenge)).toBe(false)
  expect(await deskReady(page, "a")).toEqual(before)
})

test("answers no frame whose signed receipt names another page", async ({ page, fixture }) => {
  await observeFrames(page)
  const requests = verificationRequests(page)
  // The server signs a document only for a frame request.
  const second = await page.request.get(fixture.bundleUrl("new/index.html"), { headers: { "sec-fetch-dest": "iframe" } })
  expect(second.ok()).toBe(true)
  const foreign = /data-frame-binding="([^"]+)"/.exec(await second.text())?.[1]
  if (!foreign) throw new Error("Missing signed receipt of the second page")
  await page.route("**/old/index.html", async (route) => {
    const response = await route.fetch({ headers: { ...route.request().headers(), "sec-fetch-dest": "iframe" } })
    const body = (await response.text()).replace(/data-frame-binding="[^"]+"/, `data-frame-binding="${foreign}"`)
    await route.fulfill({ response, body })
  })
  await fixture.open()
  const aDoc = pane(page, "a").frame.locator("html")
  const bDoc = pane(page, "b").frame.locator("html")
  expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue(["2"]))).toEqual(["2"])
  const secret = await signal(page, "a", { path: "new/index.html" })
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await sendFrameMessage(page, aDoc, { desk: "draft", token: secret, width: 390, anchor, view: rect, ...rect }, 1)
  await commit(page)
  expect(await sentMarks(aDoc)).toEqual([])
  expect(await markNumbers(aDoc)).toEqual([])
  expect(requests).toEqual(["POST"])
  await expect(page.getByTestId("received-draft")).toHaveText("null")
})

for (const kind of ["review", "round", "retired document"] as const) {
  test(`keeps the pane unbound on navigation: ${kind}`, async ({ page, fixture }) => {
    await observeFrames(page)
    await fixture.open()
    // Subscribe to the loaded documents, after each bootstrap has replaced about:blank.
    await signal(page, "a")
    await signal(page, "b")
    const a = pane(page, "a")
    const document = a.frame.locator("html")
    expect(await rendered(document, () => markNumbers(document), sameValue(["1"]))).toEqual(["1"])
    expect(await rendered(pane(page, "b").frame.locator("html"), () => markNumbers(pane(page, "b").frame.locator("html")), sameValue(["2"]))).toEqual(["2"])
    const previous = await deskReady(page, "a")
    const replies = kind === "retired document" ? await sentMarks(document) : []
    const requests = verificationRequests(page)
    if (kind === "retired document") {
      // Same-document navigation retains the bootstrap. A second load retires the active binding.
      await document.evaluate(() => { location.hash = "target" })
      await a.iframe.dispatchEvent("load")
    } else {
      const url = await fixture.upload(kind)
      await document.evaluate((_, href) => { location.assign(href) }, url)
    }
    expect(await rendered(page, async () => (await deskReady(page, "a")).length, sameValue(previous.length + 1))).toBe(previous.length + 1)
    const ready = (await deskReady(page, "a")).at(-1)
    expect(ready?.path).toBe("old/index.html")
    expect(ready?.secret === previous.at(-1)?.secret).toBe(kind === "retired document")
    await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
    await expect(pane(page, "b").frame.locator("html")).toHaveCSS("touch-action", "none")
    await a.frame.locator("#target").click()
    await finishGesture(page, document)

    expect(await draftCount(page)).toBe(0)
    expect(requests).toEqual([])
    expect(await sentMarks(document)).toEqual(replies)
    await expect(a.rows).toHaveCount(0)
    await expect(page.getByTestId("received-draft")).toHaveText("null")
    expect(fixture.writes).toEqual([])
  })
}

function verificationRequests(page: Page) {
  const requests: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/frame-binding") requests.push(request.method())
  })
  return requests
}

async function draftCount(page: Page) {
  return page.evaluate(() => window.deskTrace?.filter(({ data }) =>
    typeof data === "object" && data !== null && "desk" in data && data.desk === "draft").length)
}

async function finishGesture(page: Page, document: Locator) {
  // The engine removes its presentation signal in the task that posts the draft to the desk.
  await expect(document.locator("desk-marks-presented")).toHaveCount(0)
  await sendFrameMessage(page, document, { desk: "marker" }, 1)
  await commit(page)
}

function statusTrace(page: Page, side: "a" | "b") {
  return page.evaluate(side => window.deskTrace?.flatMap(({ side: sender, data }) => {
    if (sender !== side || typeof data !== "object" || data === null ||
      !("desk" in data) || typeof data.desk !== "string") return []
    return [{ kind: data.desk, ordinal: "ordinal" in data ? data.ordinal : undefined, payload: "status" in data ? data.status : data }]
  }) ?? [], side)
}

async function expectStatusReplay(page: Page, side: "a" | "b", release: "fixture-marks-observed" | "fixture-release") {
  expect(await rendered(page, async () => {
    const trace = await statusTrace(page, side)
    const queued = trace.filter(({ kind }) => kind === "fixture-held" || kind === "fixture-queued")
    return queued.length > 0 && trace.filter(({ kind }) => kind === "fixture-delivered").length === queued.length
  }, sameValue(true))).toBe(true)
  const trace = await statusTrace(page, side)
  const kinds = trace.map(({ kind }) => kind)
  const held = trace.filter(({ kind }) => kind === "fixture-held")
  expect(held).toHaveLength(1)
  expect(held[0]?.payload).toMatchObject({ desk: "status" })
  // A resize can return to the original width before binding completes.
  // Check occurrence identity separately from the structured-cloned payload.
  expect(held[0]?.ordinal).toBe(0)
  expect(trace.filter(({ kind, ordinal }) => kind === "fixture-delivered" && ordinal === 0)).toHaveLength(1)
  expect(kinds.indexOf("fixture-held")).toBeLessThan(kinds.indexOf(release))
  expect(kinds.indexOf(release)).toBeLessThan(kinds.indexOf("status"))
  const reports = trace.filter(({ kind }) => kind === "fixture-held" || kind === "fixture-queued")
  expect(reports.map(({ ordinal }) => ordinal)).toEqual(reports.map((_, index) => index))
  for (const kind of ["fixture-replaying", "fixture-delivered"]) {
    expect(trace.filter(item => item.kind === kind).map(item => item.ordinal)).toEqual(reports.map(item => item.ordinal))
  }
  const matchesHeld = ({ payload }: { payload: unknown }) => isDeepStrictEqual(payload, held[0]?.payload)
  expect(trace.filter(item => item.kind === "status" && matchesHeld(item))).toHaveLength(reports.filter(matchesHeld).length)
  const replay = trace.slice(0, kinds.lastIndexOf("fixture-delivered") + 1)
    .filter(({ kind }) => ["fixture-replaying", "status", "fixture-delivered"].includes(kind))
  expect(replay.map(({ kind }) => kind)).toEqual(reports.flatMap(() => ["fixture-replaying", "status", "fixture-delivered"]))
  expect(replay.filter(({ kind }) => kind === "status").map(({ payload }) => payload))
    .toEqual(reports.map(({ payload }) => payload))
}

test("answers only the second frame with its exact saved marks after a widthless ready", async ({ page, fixture }) => {
  await observeFrames(page, true)
  await fixture.holdSecond()
  try {
    await fixture.open()
    await signal(page, "a", { path: "old/index.html" })
    const aDoc = pane(page, "a").frame.locator("html")
    const bDoc = pane(page, "b").frame.locator("html")
    expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue(["1"]))).toEqual(["1"])
    const first = await sentMarks(aDoc)
    const readyA = await deskReady(page, "a")
    expect(readyA).toHaveLength(1)
    expect(first).toEqual([{
      desk: "marks", visible: true, draft: null, token: readyA[0]?.token,
      marks: [{ id: "agent-1-1", n: 1, selector: "#target", selected: false, color: "red",
        x: 0.1, y: 0.1, w: 0.75, h: 0.7 }],
    }])
    await fixture.releaseSecond()
    await signal(page, "b", { path: "new/index.html" })
    expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue(["2"]))).toEqual(["2"])
    const ready = await deskReady(page, "b")
    expect(ready).toEqual([{ token: expect.stringMatching(/^[a-f0-9]{32}$/),
      secret: expect.stringMatching(/^[a-f0-9]{32}$/), hasWidth: false, source: "b", path: "new/index.html" }])
    expect(await sentMarks(bDoc)).toEqual([{
      desk: "marks", visible: true, draft: null, token: ready[0]?.token,
      marks: [{ id: "agent-1-2", n: 2, selector: "#target", selected: false, color: "blue",
        x: 0.1, y: 0.1, w: 0.75, h: 0.7 }],
    }])
    const matchedToken = ready[0]?.token ?? ""
    const kinds = () => page.evaluate((token) => window.deskTrace?.flatMap(({ side, data }) => {
      if (side !== "b" || typeof data !== "object" || data === null ||
        !("desk" in data) || typeof data.desk !== "string") return []
      if (data.desk === "ready" && "receipt" in data && "token" in data && data.token === token) return ["matched-ready"]
      return data.desk === "ready" ? ["bare-ready"] : [data.desk]
    }) ?? [], matchedToken)
    expect(await rendered(page, kinds, contains("status"))).toContain("status")
    const timeline = await kinds()
    expect(timeline.indexOf("matched-ready")).toBeGreaterThanOrEqual(0)
    expect(timeline.indexOf("matched-ready")).toBeLessThan(timeline.indexOf("fixture-marks-observed"))
    expect(timeline.indexOf("fixture-marks-observed")).toBeLessThan(timeline.indexOf("status"))
    await expectStatusReplay(page, "a", "fixture-marks-observed")
    await expectStatusReplay(page, "b", "fixture-marks-observed")
    expect(await sentMarks(aDoc)).toEqual(first)
  } finally {
    await fixture.releaseSecond()
  }
})

test("shows the overlay again for a repeated selection with the same selector and rectangle", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const b = pane(page, "b")
  const bDoc = b.frame.locator("html")
  const target = b.frame.locator("#target")
  const output = page.getByTestId("received-draft")
  const overlay = () => bDoc.evaluate((element) => {
    const layer = element.ownerDocument.defaultView?.frameTrace?.layer
    const host = layer?.host
    return {
      opacity: host instanceof HTMLElement ? host.style.opacity : null,
      hasDraft: Array.from(layer?.querySelectorAll("div") ?? [])
        .some((box) => box instanceof HTMLElement && box.style.borderStyle === "dashed"),
    }
  })
  expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue(["2"]))).toEqual(["2"])
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  expect(await rendered(bDoc, () => bDoc.evaluate((element) =>
    element instanceof HTMLElement && element.style.touchAction === "none"), sameValue(true))).toBe(true)
  const initial = (await sentMarks(bDoc)).length
  await target.click()
  await expect(output).toContainText('"desk":"draft"')
  expect(await rendered(bDoc, async () => (await sentMarks(bDoc)).length, sameValue(initial + 1))).toBe(initial + 1)
  expect(await rendered(bDoc, overlay, sameValue({ opacity: "", hasDraft: true }))).toEqual({ opacity: "", hasDraft: true })
  const firstDraft = await output.textContent()
  expect(firstDraft).toContain('"selector":"#target"')
  const note = page.getByRole("textbox", { name: "Mit látsz itt?" })
  await note.hover()
  await page.mouse.wheel(0, -1300)
  await expect(target).toBeInViewport({ ratio: 1 })
  await target.click()
  expect(await rendered(bDoc, async () => (await sentMarks(bDoc)).length, sameValue(initial + 2))).toBe(initial + 2)
  expect(await rendered(bDoc, overlay, sameValue({ opacity: "", hasDraft: true }))).toEqual({ opacity: "", hasDraft: true })
  expect(await output.textContent()).toBe(firstDraft)
})

test("rejects a receipt whose signature the verifier refuses without marks, toast or desk change", async ({ page, fixture }) => {
  await observeFrames(page)
  const before = await fixture.state()
  let tamperedToken = ""
  await page.route("**/old/index.html", async (route) => {
    const response = await route.fetch({
      headers: { ...route.request().headers(), "sec-fetch-dest": "iframe" },
    })
    const html = await response.text()
    const match = /data-frame-binding="([^"]+)"/.exec(html)
    if (!match?.[1]) throw new Error("Missing frame receipt in served HTML")
    const receipt: unknown = JSON.parse(decodeURIComponent(match[1]))
    if (typeof receipt !== "object" || receipt === null ||
      !("token" in receipt) || typeof receipt.token !== "string") throw new Error("Invalid frame receipt")
    tamperedToken = receipt.token
    const tampered = { ...receipt, proof: "0".repeat(64) }
    const body = html.replace(match[0], `data-frame-binding="${encodeURIComponent(JSON.stringify(tampered))}"`)
    await route.fulfill({ response, body })
  })
  const rejection = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/frame-binding" && response.status() === 400)
  await fixture.open()
  await rejection
  const a = pane(page, "a")
  const b = pane(page, "b")
  const aDoc = a.frame.locator("html")
  const bDoc = b.frame.locator("html")
  expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue(["2"]))).toEqual(["2"])
  expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue([]))).toEqual([])
  expect(await sentMarks(aDoc)).toEqual([])
  await expect(page.locator("[data-slot='toast']")).toHaveCount(0)
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await sendFrameMessage(page, aDoc, {
    desk: "draft", token: tamperedToken, width: 390, anchor, view: rect, ...rect,
  }, 1)
  await commit(page)
  await expect(page.getByTestId("received-draft")).toHaveText("null")
  await sendFrameMessage(page, aDoc, { desk: "status", token: tamperedToken, width: minWidthPx, found: [] }, 2)
  await commit(page)
  await expect(a.rows).toHaveCount(0)
  await expect(page.locator("[data-slot='toast']")).toHaveCount(0)
  expect(await fixture.state()).toEqual(before)
  expect(fixture.writes).toEqual([])
})

test("keeps the first geometry while its capture is held and answers the repeated second draft", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const b = pane(page, "b")
  const bDoc = b.frame.locator("html")
  expect(await rendered(bDoc, () => markNumbers(bDoc), sameValue(["2"]))).toEqual(["2"])
  const token = await signal(page, "b")
  const ready = (await deskReady(page, "b"))[0]
  if (!ready) throw new Error("Missing frame ready")
  const initial = await sentMarks(bDoc)
  const first = {
    desk: "draft", token, width: 390, anchor: { selector: "#first", text: "Első" },
    view: { x: 0.1, y: 0.1, w: 0.25, h: 0.25 }, x: 0.1, y: 0.1, w: 0.25, h: 0.25,
  }
  const second = {
    desk: "draft", token, width: 390, anchor: { selector: "#second", text: "Második" },
    view: { x: 0.3, y: 0.3, w: 0.4, h: 0.5 }, x: 0.3, y: 0.3, w: 0.4, h: 0.5,
  }
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await page.evaluate(() => { window.holdFixtureCapture = true })
  await sendFrameMessage(page, bDoc, first, 1)
  expect(await rendered(page, () => page.evaluate(() => typeof window.releaseFixtureCapture), sameValue("function"))).toBe("function")
  await sendFrameMessage(page, bDoc, second, 2)
  await commit(page)
  expect(await sentMarks(bDoc)).toEqual(initial)
  await page.evaluate(() => {
    if (!window.releaseFixtureCapture) throw new Error("Missing held capture")
    window.releaseFixtureCapture()
  })
  expect(await rendered(bDoc, async () => (await sentMarks(bDoc)).length, sameValue(initial.length + 1))).toBe(initial.length + 1)
  await expectCapturePicture(page)
  await b.iframe.scrollIntoViewIfNeeded()
  await sendFrameMessage(page, bDoc, second, 3)
  expect(await rendered(bDoc, async () => (await sentMarks(bDoc)).length, sameValue(initial.length + 2))).toBe(initial.length + 2)
  await commit(page)
  const messages = await sentMarks(bDoc)
  expect(messages).toHaveLength(initial.length + 2)
  const replies = messages.slice(initial.length)
  const marks = [{ id: "agent-1-2", n: 2, selector: "#target", selected: false, color: "blue",
    x: 0.1, y: 0.1, w: 0.75, h: 0.7 }]
  expect(replies).toEqual([
    { desk: "marks", visible: true, token: ready.token, marks,
      draft: { selector: "#first", x: 0.1, y: 0.1, w: 0.25, h: 0.25 } },
    { desk: "marks", visible: true, token: ready.token, marks,
      draft: { selector: "#second", x: 0.3, y: 0.3, w: 0.4, h: 0.5 } },
  ])
})

for (const resize of [false, true]) {
  const title = resize ? "replays each width report once when the original width returns before binding"
    : "reveals only the second of two rows selected before the width report arrives"
  test(title, async ({ page, fixture }) => {
    await observeFrames(page, "manual")
    const a = pane(page, "a")
    if (resize) {
      const binding = Promise.withResolvers<undefined>()
      await page.route("**/frame-binding", async route => {
        await binding.promise
        await route.continue()
      })
      try {
        await fixture.open()
        const widths = async () => (await statusTrace(page, "a")).flatMap(({ kind, payload }) =>
          (kind === "fixture-held" || kind === "fixture-queued") && typeof payload === "object" && payload !== null &&
            "width" in payload && typeof payload.width === "number" ? [payload.width] : [])
        const initial = await rendered(page, () => a.iframe.evaluate(frame => frame.clientWidth), width => width > 0)
        expect(await rendered(page, widths, values => values.includes(initial))).toContain(initial)
        const style = await a.iframe.evaluate(frame => frame.style.width)
        await a.iframe.evaluate(frame => { frame.style.width = "390px" })
        expect(await rendered(page, widths, values => values.includes(390))).toContain(390)
        await a.iframe.evaluate((frame, width) => { frame.style.width = width }, style)
        expect(await rendered(page, async () => (await widths()).slice(-3), sameValue([initial, 390, initial])))
          .toEqual([initial, 390, initial])
      } finally {
        binding.resolve(undefined)
      }
    } else {
      await fixture.open()
    }
    const b = pane(page, "b")
    const aDoc = a.frame.locator("html")
    const bDoc = b.frame.locator("html")
    await expect(a.rows).toHaveCount(1)
    await expect(b.rows).toHaveCount(1)
    await a.rows.getByRole("button", { name: /Régi kosár/ }).click()
    await expect(a.iframe).toHaveCSS("width", "390px")
    await expect(b.iframe).toHaveCSS("width", "390px")
    await b.rows.getByRole("button", { name: /Új kosár/ }).click()
    await expect(b.rows.getByRole("button", { name: /Új kosár/ })).toHaveAttribute("aria-current", "true")
    expect(await reveals(aDoc)).toEqual([])
    expect(await reveals(bDoc)).toEqual([])
    for (const side of ["a", "b"] as const) {
      expect(await rendered(page, async () => (await statusTrace(page, side)).map(({ kind }) => kind), contains("fixture-held"))).toContain("fixture-held")
      expect((await statusTrace(page, side)).map(({ kind }) => kind)).not.toContain("status")
    }
    await releaseWidthReport(aDoc)
    await releaseWidthReport(bDoc)
    const statusSides = () => page.evaluate(() => window.deskTrace?.flatMap(({ side, data }) =>
      side && typeof data === "object" && data !== null &&
      "desk" in data && data.desk === "status" ? [side] : []) ?? [])
    expect(await rendered(page, async () => [...new Set(await statusSides())].sort(), sameValue(["a", "b"]))).toEqual(["a", "b"])
    await expectStatusReplay(page, "a", "fixture-release")
    await expectStatusReplay(page, "b", "fixture-release")
    expect(await rendered(bDoc, () => reveals(bDoc), sameValue([{ desk: "reveal", id: "agent-1-2" }]))).toEqual([{ desk: "reveal", id: "agent-1-2" }])
    expect(await rendered(aDoc, () => reveals(aDoc), sameValue([]))).toEqual([])
  })
}

for (const failure of ["transport", "server"] as const) {
  test(`shows a red toast when frame verification fails with a ${failure} failure`, async ({ page, fixture }) => {
    await observeFrames(page)
    await page.route("**/frame-binding", async (route) => {
      if (failure === "transport") await route.abort("failed")
      else await route.fulfill({ status: 500, contentType: "text/plain", body: "A keret ellenőrzése hibás" })
    })
    await fixture.open()
    const toast = page.locator("[data-slot='toast']")
      .filter({ hasText: "A HTML keret ellenőrzése nem sikerült" }).first()
    await expect(toast).toBeVisible()
    await expect(toast.locator("[data-slot='toast-title']")).toHaveText("A HTML keret ellenőrzése nem sikerült")
    await expect(toast.locator("[data-slot='toast-icon'] svg")).toHaveClass(/text-destructive/)
    if (failure === "server") {
      await expect(toast.locator('[data-slot="toast-description"]')).toHaveText("A kérés sikertelen (HTTP 500).")
    }
  })
}

for (const gesture of ["outside release", "browser cancellation"] as const) {
  test(`discards a drag on ${gesture} without creating a draft or writing to storage`, async ({ page, fixture, context }) => {
    await observeFrames(page)
    const stored = await fixture.state()
    await fixture.open()
    const { frame, iframe } = pane(page, "b")
    const document = frame.locator("html")
    const target = frame.locator("#target")
    expect(await rendered(document, () => markNumbers(document), sameValue(["2"]))).toEqual(["2"])
    await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
    expect(await rendered(document, () => document.evaluate((element) => (element instanceof HTMLElement) &&
      element.style.touchAction === "none"), sameValue(true))).toBe(true)
    const box = await target.boundingBox()
    const frameBox = await iframe.boundingBox()
    if (!box || !frameBox) throw new Error("Missing drag geometry")
    const x = box.x + 30
    const y = box.y + 25
    if (gesture === "outside release") {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(frameBox.x - 12, y, { steps: config.pointerSteps })
      await page.mouse.up()
      await page.mouse.move(x, y)
    } else {
      const session = await context.newCDPSession(page)
      try {
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove", touchPoints: [{ x: x + 40, y: y + 30 }],
        })
        await session.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] })
        expect(await rendered(document, () => document.evaluate((element) =>
          element.ownerDocument.defaultView?.frameTrace?.releases), contains("pointercancel"))).toContain("pointercancel")
      } finally {
        await session.detach()
      }
    }
    const received = page.getByTestId("received-draft")
    async function expectUnchanged() {
      await expect(received).toHaveText("null")
      expect(await fixture.state()).toEqual(stored)
      expect(fixture.writes).toEqual([])
    }

    await finishGesture(page, document)
    expect(await draftCount(page)).toBe(0)
    await expectUnchanged()

    await target.click()
    await expect(received).toContainText('"desk":"draft"')
    await cancelCapturedDraft(page, target)
    await expectUnchanged()
  })
}

test("keeps the same document without another ready on a synthetic persisted pageshow", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const aDoc = pane(page, "a").frame.locator("html")
  expect(await rendered(aDoc, () => markNumbers(aDoc), sameValue(["1"]))).toEqual(["1"])
  const readyCount = () => page.evaluate(() => window.deskTrace?.filter(({ side, data }) =>
    side === "a" && typeof data === "object" && data !== null && "desk" in data && data.desk === "ready").length)
  const before = await readyCount()
  expect(before).toBeGreaterThan(0)
  const navigations: string[] = []
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.url() === fixture.bundleUrl("old/index.html")) {
      navigations.push(request.url())
    }
  })
  await aDoc.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }))
  })
  await sendFrameMessage(page, aDoc, { desk: "marker" }, 1)
  expect(navigations).toEqual([])
  expect(await aDoc.evaluate(() => window.frameTrace?.pageshows)).toEqual([false, true])
  expect(await readyCount()).toBe(before)
})

test("cancels drawing from the width control after switching reviews", async ({ page, fixture }) => {
  const nextEntry = await fixture.upload("review")
  await fixture.open()
  const { iframe } = pane(page, "a")
  await expect(iframe).toHaveAttribute("src", fixture.bundleUrl("old/index.html"))
  await expect(page.getByRole("button", { name: "Következő váró" })).toBeEnabled()
  await page.keyboard.press("]")
  await expect(iframe).toHaveAttribute("src", nextEntry)

  const toggle = page.getByRole("button", { name: "Jelölés rajzolása" })
  const width = page.getByRole("button", { name: "390 px", exact: true })
  await toggle.click()
  await width.click()
  await expect(width).toBeFocused()
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("Escape")

  await expect(iframe).toHaveAttribute("src", nextEntry)
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await expect(toggle).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("fixture-screen")).toHaveText("inbox")
})
