import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Locator, type Page } from "@playwright/test"
import { pane, test } from "./fixture.ts"
import { deskReady, markNumbers, observeFrames, sendFrameMessage } from "./instrumentation.ts"

const evidence = fileURLToPath(new URL("../../../../docs/evidence/issue-57/", import.meta.url))
test.use({ viewport: { width: 1400, height: 1300 }, deviceScaleFactor: 1, colorScheme: "light" })

async function screenshot(page: Page, name: string) {
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: join(evidence, name), scale: "css" })
}

async function signal(page: Page, side: "a" | "b") {
  await expect.poll(async () => (await deskReady(page, side)).length).toBeGreaterThan(0)
  const ready = (await deskReady(page, side)).at(-1)
  if (!ready) throw new Error("Missing frame ready")
  return ready.secret
}

async function sentMarks(document: Locator) {
  return document.evaluate((element) => element.ownerDocument.defaultView?.frameTrace?.messages
    .filter((message) => typeof message === "object" && message !== null &&
      "desk" in message && message.desk === "marks") ?? [])
}

test("keeps numbered marks and lists on their own pane and package page, and opens the original picture", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const a = pane(page, "a")
  const b = pane(page, "b")
  const aDoc = a.frame.locator("html")
  const bDoc = b.frame.locator("html")
  await expect(a.iframe).toHaveAttribute("sandbox", "allow-scripts")
  await expect(b.iframe).toHaveAttribute("sandbox", "allow-scripts")
  await expect(a.iframe).toHaveAttribute("src", fixture.bundleUrl("old/index.html"))
  await expect(b.iframe).toHaveAttribute("src", fixture.bundleUrl("new/index.html"))
  await expect(a.frame.getByRole("heading", { name: "Régi kosár" })).toBeVisible()
  await expect(a.frame.locator("desk-marks-layer")).toHaveCount(1)
  await expect.poll(() => page.evaluate(() => window.deskTrace?.map(({ side, data }) => [
    side, typeof data === "object" && data !== null && "desk" in data ? data.desk : null,
  ]))).toContainEqual(["a", "ready"])
  await expect.poll(() => aDoc.evaluate((element) => element.ownerDocument.defaultView?.frameTrace?.messages
    .map((data) => typeof data === "object" && data !== null && "desk" in data ? data.desk : null)))
    .toContain("marks")
  await expect.poll(() => markNumbers(aDoc)).toEqual(["1"])
  await expect.poll(() => markNumbers(bDoc)).toEqual(["2"])
  await expect(a.rows).toHaveCount(1)
  await expect(b.rows).toHaveCount(1)
  await expect(a.rows).toContainText("Régi kosár")
  await expect(b.rows).toContainText("Új kosár")
  await expect(b.rows.getByText("390 px szélességen készült")).toBeVisible()
  for (const [side, document] of [["a", aDoc], ["b", bDoc]] as const) {
    const ready = (await deskReady(page, side)).at(-1)
    if (!ready) throw new Error("Missing frame ready")
    await expect(document).toHaveAttribute("data-reply-signal", ready.token)
    expect(ready.token).not.toBe(ready.secret)
  }
  await screenshot(page, "frame-markers.png")
  const originalSignal = await signal(page, "a")
  await a.frame.getByRole("link", { name: "Részletek" }).click()
  await expect.poll(() => markNumbers(aDoc)).toEqual(["3"])
  await expect(a.rows).toContainText("Kosár részletei")
  expect(await signal(page, "a")).not.toBe(originalSignal)
  await expect.poll(() => markNumbers(bDoc)).toEqual(["2"])
  await a.frame.getByRole("button", { name: "Vissza a kosárba" }).click()
  await expect.poll(() => markNumbers(aDoc)).toEqual(["1"])
  await expect(a.rows).toContainText("Régi kosár")
  expect(await signal(page, "a")).not.toBe(originalSignal)
  await sendFrameMessage(page, aDoc, { desk: "status", token: originalSignal, width: 1, found: [] }, 1)
  await expect(a.rows.getByText("Most nem látszik")).toHaveCount(0)

  await b.rows.getByRole("button", { name: /Új kosár/ }).click()
  await expect(b.iframe).toHaveCSS("width", "390px")
  await expect(b.rows.getByText("390 px szélességen készült")).toHaveCount(0)
  await b.frame.locator("#target").evaluate((element) => { element.textContent = "Módosult elemszöveg" })
  await expect.poll(() => markNumbers(bDoc)).toEqual(["2"])
  await expect(b.rows).toContainText("Eredeti elemszöveg")
  await b.frame.locator("#scroller").evaluate((element) => { element.scrollTop = element.scrollHeight })
  await expect.poll(() => markNumbers(bDoc)).toEqual([])
  await expect(b.rows.getByText("Most nem látszik")).toHaveCount(0)
  await b.frame.locator("#target").evaluate((element) => { element.remove() })
  await expect(b.rows.getByText("Most nem látszik")).toBeVisible()
  await b.rows.getByRole("button", { name: "2. jelölés képe" }).click()
  const picture = page.getByRole("dialog").getByRole("img", { name: "A megjelölt HTML-oldal" })
  await expect(picture).toBeVisible()
  await expect(picture).toHaveAttribute("src", `data:image/png;base64,${fixture.original}`)
  await expect.poll(() => picture.evaluate((element) =>
    element instanceof HTMLImageElement && element.complete && element.naturalWidth)).toBe(18)
})

const rect = { x: 0.25, y: 0.75, w: 0.5, h: 1 }
const anchor = { selector: "#target", text: "Érvényes szöveg" }

test("rejects malformed or unauthenticated messages and confines valid messages to temporary drafts", async ({ page, fixture }) => {
  await observeFrames(page)
  const before = await fixture.state()
  await fixture.open()
  const a = pane(page, "a")
  const b = pane(page, "b")
  const aDoc = a.frame.locator("html")
  const bDoc = b.frame.locator("html")
  await expect.poll(() => markNumbers(aDoc)).toEqual(["1"])
  await expect.poll(() => markNumbers(bDoc)).toEqual(["2"])
  const token = await signal(page, "b")
  const draft = { desk: "draft", token, width: 390, anchor, view: rect, ...rect }
  const status = { desk: "status", token, width: 390, found: ["agent-1-2"] }
  const output = page.getByTestId("received-draft")
  const saved = page.getByRole("list", { name: "Jelölések" })
  const originalList = await saved.innerText()
  const measured = await bDoc.evaluate((element) => element.ownerDocument.defaultView?.innerWidth)
  let sequence = 0
  const check = async (message: Record<string, unknown>, expected: string, document = bDoc) => {
    await sendFrameMessage(page, document, message, ++sequence)
    await expect(output).toHaveText(expected)
    expect(await saved.innerText()).toBe(originalList)
    expect(await fixture.state()).toEqual(before)
    expect(fixture.writes).toEqual([])
  }
  const invalid = [
    { ...draft, token: "0".repeat(32) },
    { ...draft, anchor: { ...anchor, selector: "x".repeat(4001) } },
    { ...status, found: Array.from({ length: 201 }, () => "id") },
    { ...status, width: 10001, found: [] },
  ]
  await check(draft, "null", aDoc)
  for (const message of invalid) await check(message, "null")
  await screenshot(page, "rejected-frame-state.png")

  const firstText = "sz".repeat(100)
  const longAnchor = { text: firstText + " további szöveg", selector: "x".repeat(4000) }
  await sendFrameMessage(page, bDoc, { ...draft, width: 10000, anchor: longAnchor }, ++sequence)
  const expectedDraft = (fields: object) => JSON.stringify({
    sideId: "b", htmlPage: "new/index.html",
    mark: { desk: "draft", width: 10000, anchor: { selector: longAnchor.selector, text: firstText },
      ...rect, view: rect, ...fields },
  })
  await expect(output).toHaveText(expectedDraft({}))
  expect(await fixture.state()).toEqual(before)
  const missingSignal = { ...draft }
  Reflect.deleteProperty(missingSignal, "token")
  for (const message of [
    ...invalid, { ...draft, desk: "unknown" }, missingSignal, { desk: "ready", token },
    { ...draft, anchor: { selector: anchor.selector } }, { ...draft, anchor: { ...anchor, text: 17 } },
  ]) await check(message, expectedDraft({}))
  for (const field of ["x", "y", "w", "h"]) {
    const outer = { ...draft }
    const view = { ...rect }
    Reflect.deleteProperty(outer, field)
    Reflect.deleteProperty(view, field)
    await check(outer, expectedDraft({}))
    await check({ ...draft, view }, expectedDraft({}))
    for (const value of [NaN, Infinity]) {
      await check({ ...draft, [field]: value }, expectedDraft({}))
      await check({ ...draft, view: { ...rect, [field]: value } }, expectedDraft({}))
    }
  }
  for (const field of ["w", "h"]) {
    for (const [value, clamped] of [[-0.25, 0], [1.25, 1]]) {
      const message = { ...draft, width: 10000, anchor: longAnchor }
      await check({ ...message, [field]: value }, expectedDraft({ [field]: clamped }))
      await check({ ...message, view: { ...rect, [field]: value } }, expectedDraft({ view: { ...rect, [field]: clamped } }))
    }
  }
  const found = Array.from({ length: 200 }, () => "i".repeat(100))
  await sendFrameMessage(page, bDoc, { ...status, width: 10000, found }, ++sequence)
  await expect(b.rows.getByText("Most nem látszik")).toBeVisible()
  await sendFrameMessage(page, bDoc, { ...status, width: measured }, ++sequence)
  await check({ desk: "draft-cancel", token }, "null")
})

test("answers only the second frame with its exact saved marks after a widthless ready", async ({ page, fixture }) => {
  await observeFrames(page, true)
  await fixture.holdSecond()
  try {
    const opening = fixture.open()
    const aDoc = pane(page, "a").frame.locator("html")
    const bDoc = pane(page, "b").frame.locator("html")
    await expect.poll(() => markNumbers(aDoc)).toEqual(["1"])
    const first = await sentMarks(aDoc)
    expect(first).toHaveLength(1)
    await fixture.releaseSecond()
    await opening
    await expect.poll(() => markNumbers(bDoc)).toEqual(["2"])
    const ready = await deskReady(page, "b")
    expect(ready).toEqual([{ token: expect.stringMatching(/^[a-f0-9]{32}$/),
      secret: expect.stringMatching(/^[a-f0-9]{32}$/), hasWidth: false, source: "b" }])
    expect(await sentMarks(bDoc)).toEqual([{
      desk: "marks", visible: true, draft: null, token: ready[0]?.token,
      marks: [{ id: "agent-1-2", n: 2, selector: "#target", selected: false, color: "blue",
        x: 0.1, y: 0.1, w: 0.75, h: 0.7 }],
    }])
    expect(await sentMarks(aDoc)).toEqual(first)
    const kinds = () => page.evaluate(() => window.deskTrace?.flatMap(({ side, data }) =>
      side === "b" && typeof data === "object" && data !== null &&
      "desk" in data && typeof data.desk === "string" ? [data.desk] : []) ?? [])
    await expect.poll(kinds).toContain("status")
    const timeline = await kinds()
    expect(timeline.indexOf("ready")).toBeLessThan(timeline.indexOf("fixture-marks-observed"))
    expect(timeline.indexOf("fixture-marks-observed")).toBeLessThan(timeline.indexOf("status"))
  } finally {
    await fixture.releaseSecond()
  }
})

for (const gesture of ["outside release", "browser cancellation"] as const) {
  test(`discards a drag on ${gesture} without creating a draft or writing to storage`, async ({ page, fixture, context }) => {
    await observeFrames(page)
    const stored = await fixture.state()
    await fixture.open()
    const { frame, iframe } = pane(page, "b")
    const document = frame.locator("html")
    const target = frame.locator("#target")
    await expect.poll(() => markNumbers(document)).toEqual(["2"])
    await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
    await expect.poll(() => document.evaluate((element) => (element instanceof HTMLElement) &&
      element.style.touchAction === "none")).toBe(true)
    const box = await target.boundingBox()
    const frameBox = await iframe.boundingBox()
    if (!box || !frameBox) throw new Error("Missing drag geometry")
    const x = box.x + 30
    const y = box.y + 25
    if (gesture === "outside release") {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(frameBox.x - 12, y, { steps: 8 })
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
        await expect.poll(() => document.evaluate((element) =>
          element.ownerDocument.defaultView?.frameTrace?.releases)).toContain("pointercancel")
      } finally {
        await session.detach()
      }
    }
    await document.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => { requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) }) })
    }))
    await expect(page.getByTestId("received-draft")).toHaveText("null")
    expect(await fixture.state()).toEqual(stored)
    expect(fixture.writes).toEqual([])

    await target.click()
    await expect(page.getByTestId("received-draft")).toContainText('"desk":"draft"')
    await target.press("Escape")
    await expect(page.getByTestId("received-draft")).toHaveText("null")
    expect(await fixture.state()).toEqual(stored)
    expect(fixture.writes).toEqual([])
  })
}
