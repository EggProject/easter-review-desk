import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { options } from "./config.ts"
import { expect, type Locator, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { Schema } from "effect"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { openReview, test, zoomTab } from "./fixture.ts"
import { captureReference, hash, pixelSamples, previewBytes, publishedPictureSize, recordPicture } from "./pictures.ts"
import { expectCartPicture } from "../ci-browser-smoke/picture.ts"

const decode = Schema.decodeUnknownSync(Schema.toCodecJson(SnapshotResponse))
const decodeGolden = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  referenceWidth: Schema.Number, referenceHeight: Schema.Number,
  visibleRows: Schema.Array(Schema.String),
  row: Schema.Array(Schema.Number), listScrollbar: Schema.Array(Schema.Number), pageScrollbar: Schema.Array(Schema.Number),
})))
const rowGolden = decodeGolden(await readFile(new URL("../../goldens/html-mark-capture/row-twenty.json", import.meta.url), "utf8"))
const noteText = "ez a gomb mobilon lelóg"

function pane(page: Page, id: "a" | "b") {
  return page.locator(`[data-html-pane="${id}"] iframe`)
}

const note = (page: Page) => page.getByRole("textbox", { name: "Mit látsz itt?" })
const preview = (page: Page) => page.locator("form").getByRole("img", { name: "A megjelölt HTML-oldal" })
const start = (page: Page) => page.getByRole("button", { name: "Jelölés rajzolása" })
const requests = (page: Page) => page.evaluate(() => window.captureTrace.requests)

async function box(locator: Locator) {
  const rect = await locator.boundingBox()
  if (!rect) throw new Error("Missing visible geometry")
  return rect
}

function visibleBox(iframe: Locator) {
  return iframe.evaluate((element) => new Promise<Awaited<ReturnType<typeof box>>>((resolve, reject) => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect()
      if (!entry?.isIntersecting) {
        reject(new Error("Missing visible frame geometry"))
        return
      }
      const { x, y, width, height } = entry.intersectionRect
      resolve({ x, y, width, height })
    })
    observer.observe(element)
  }))
}

async function frameReference(iframe: Locator) {
  const layer = iframe.contentFrame().locator("desk-marks-layer")
  await layer.evaluate((element) => { if (element instanceof HTMLElement) element.style.visibility = "hidden" })
  try {
    const { x, y, width, height } = await visibleBox(iframe)
    return await captureReference(iframe.page(), {
      x: Math.round(x), y: Math.round(y),
      width: Math.round(x + width) - Math.round(x), height: Math.round(y + height) - Math.round(y),
    })
  } finally {
    await layer.evaluate((element) => { if (element instanceof HTMLElement) element.style.visibility = "" })
  }
}

async function enableDrawing(page: Page, iframe: Locator) {
  await start(page).click()
  expect(await rendered(iframe.contentFrame().locator("html"), () => iframe.contentFrame().locator("html").evaluate((root) =>
    root instanceof HTMLElement && root.style.touchAction === "none"), matches(true))).toBe(true)
}

async function scrollList(iframe: Locator) {
  const list = iframe.contentFrame().locator(".product-list")
  await list.evaluate((element) => { element.scrollTop = 850 })
  const visible = await list.evaluate((element) => {
    const view = element.getBoundingClientRect()
    return [...element.children].filter((row) => {
      const rect = row.getBoundingClientRect()
      return rect.top >= view.top && rect.bottom <= view.bottom
    }).map((row) => row.textContent)
  })
  expect(visible).toEqual(rowGolden.visibleRows)
  return list
}

async function selection(page: Page) {
  return preview(page).locator("..").locator("div[aria-hidden=true]").evaluate((element) =>
    ["left", "top", "width", "height"].map((property) => {
      if (!(element instanceof HTMLElement)) throw new Error("Missing preview outline")
      return Number.parseFloat(element.style.getPropertyValue(property)) / 100
    }))
}

async function expectSelection(page: Page, crop: Awaited<ReturnType<typeof box>>, target: Awaited<ReturnType<typeof box>>) {
  const [x, y, w, h] = await selection(page)
  if (x === undefined || y === undefined || w === undefined || h === undefined) throw new Error("Missing crop geometry")
  expect(x * crop.width).toBeCloseTo(target.x - crop.x, options.precision)
  expect(y * crop.height).toBeCloseTo(target.y - crop.y, options.precision)
  expect(w * crop.width).toBeCloseTo(target.width, options.precision)
  expect(h * crop.height).toBeCloseTo(target.height, options.precision)
}

async function storedReview(page: Page, id: string) {
  const response = await page.request.get(new URL(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(id)), page.url()).href)
  expect(response.ok()).toBe(true)
  return decode(await response.json())
}

async function mediaBytes(page: Page, path: string) {
  const response = await page.request.get(new URL(path, page.url()).href)
  expect(response.ok()).toBe(true)
  return response.body()
}

test("captures row twenty and both scrollbars before typing, colors the overlay, and saves the original bytes", async ({ chromePage: page, desk }, info) => {
  await openReview(page, desk, "scroll")
  expect(await publishedPictureSize(page)).toEqual([rowGolden.referenceWidth, rowGolden.referenceHeight])
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  const iframe = pane(page, "a")
  await expect(iframe).toHaveCSS("width", "390px")
  const frame = iframe.contentFrame()
  const list = await scrollList(iframe)
  const row = list.getByText("20. termék", { exact: true })
  const palette = await page.evaluate(() => {
    const sample = document.createElement("span")
    document.body.append(sample)
    const values = ["red", "blue", "green", "yellow", "purple"].map((color) => {
      sample.style.backgroundColor = `var(--mark-${color})`
      return getComputedStyle(sample).backgroundColor
    })
    sample.remove()
    return values
  })
  expect(await rendered(frame.locator("html"), () => frame.locator("html").evaluate(() =>
    [...(window.captureTrace.overlay?.querySelectorAll("span") ?? [])].map((element) => ({
      number: Number(element.textContent), color: getComputedStyle(element).backgroundColor,
    })).sort((a, b) => a.number - b.number)), matches([
    { number: 1, color: palette[4] },
    { number: 2, color: palette[1] },
    { number: 3, color: palette[0] },
    { number: 4, color: palette[2] },
    { number: 5, color: palette[3] },
  ]))).toEqual([
    { number: 1, color: palette[4] },
    { number: 2, color: palette[1] },
    { number: 3, color: palette[0] },
    { number: 4, color: palette[2] },
    { number: 5, color: palette[3] },
  ])
  for (const [label, color] of [["Lila agentjelölés", palette[4]], ["Alapértelmezett agentjelölés", palette[1]]] as const) {
    await expect(page.getByRole("listitem").filter({ hasText: label }).locator('[data-slot="badge"][data-variant="default"]'))
      .toHaveCSS("background-color", color ?? "")
  }
  const reference = await frameReference(iframe)
  await enableDrawing(page, iframe)
  const iframeBox = await box(iframe)
  const rowBox = await box(row)
  const listBox = await box(list)
  await row.click()
  const before = await previewBytes(preview(page))
  await expectCartPicture(before, await reference(), info)
  await expect(note(page)).toHaveValue("")
  expect(await requests(page)).toBe(1)
  await expectSelection(page, iframeBox, rowBox)
  const [pageScrollbarX, pageScrollbarY] = await frame.locator("html").evaluate((root) => [
    Math.floor((root.clientWidth + innerWidth) / 2),
    Math.floor(root.clientHeight / 4),
  ])
  const rowY = Math.round(rowBox.y - iframeBox.y + rowBox.height / 5)
  const pixels = await pixelSamples(page, before, [
    [Math.round(rowBox.x - iframeBox.x + rowBox.width / 2), rowY],
    [Math.round(rowBox.x - iframeBox.x + 1), rowY],
    [Math.floor((rowBox.x + rowBox.width + listBox.x + listBox.width) / 2 - iframeBox.x),
      Math.round(listBox.y - iframeBox.y + listBox.height * 0.8)],
    [pageScrollbarX, pageScrollbarY],
  ])
  expect(pixels).toEqual([rowGolden.row, rowGolden.row, rowGolden.listScrollbar, rowGolden.pageScrollbar])
  await info.attach("row-twenty-raw", { body: before, contentType: "image/png" })
  await recordPicture(page, "html-select.png")
  const colors = page.getByRole("group", { name: "A jelölés színe" }).getByRole("button")
  await expect(colors).toHaveCount(5)
  expect(await colors.locator("span").evaluateAll((swatches) =>
    swatches.map((swatch) => getComputedStyle(swatch).backgroundColor))).toEqual(palette)
  await expect(colors.and(page.locator('[aria-pressed="true"]'))).toHaveAccessibleName("Kék")
  const draftBorders = () => frame.locator("html").evaluate(() =>
    [...(window.captureTrace.overlay?.querySelectorAll("div") ?? [])].map((element) => getComputedStyle(element))
      .filter((style) => style.borderTopWidth === "3px" && style.borderTopStyle === "dashed")
      .map((style) => style.borderTopColor))
  expect(await rendered(frame.locator("html"), draftBorders, matches([palette[1]]))).toEqual([palette[1]])
  await page.getByRole("button", { name: "Sárga", exact: true }).click()
  await expect(colors.and(page.locator('[aria-pressed="true"]'))).toHaveAccessibleName("Sárga")
  const yellow = palette[3]
  if (!yellow) throw new Error("Missing yellow theme color")
  await expect(preview(page).locator("..").locator("div[aria-hidden=true]")).toHaveCSS("border-top-color", yellow)
  expect(await rendered(frame.locator("html"), draftBorders, matches([palette[1]]))).toEqual([palette[1]])
  const messages = () => frame.locator("html").evaluate(() => window.captureTrace.frameMessages)
  const initialMessages = await messages()
  await note(page).pressSequentially("0123456789")
  await expect(note(page)).toHaveValue("0123456789")
  expect((await messages()) - initialMessages).toBe(0)
  await note(page).fill(noteText)
  await list.evaluate((element) => { element.scrollTop = 0 })
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  const saved = page.getByRole("listitem").filter({ hasText: noteText })
  await expect(saved.getByRole("button", { name: /jelölés képe/ })).toBeVisible()
  await expect(saved.locator('[data-slot="badge"][data-variant="default"]')).toHaveCSS("background-color", yellow)
  expect(await requests(page)).toBe(1)
  const own = (await storedReview(page, desk.ids.scroll)).markers.find((marker) => marker.note === noteText)
  expect(own).toMatchObject({ n: 6, color: "yellow", sideId: "a", width: 390, x: 0, y: 0, w: 1, h: 1,
    anchor: { text: "20. termék" } })
  if (!own?.picture) throw new Error("Missing saved crop")
  expect(await mediaBytes(page, own.picture.src)).toEqual(before)
  await page.reload()
  await expect(saved).toContainText("6")
  await saved.getByRole("button", { name: new RegExp(noteText) }).click()
  await expect(iframe).toHaveCSS("width", "390px")
  await iframe.scrollIntoViewIfNeeded()
  expect(await rendered(frame.locator("html"), () => frame.locator("html").evaluate((_root, number) =>
    [...(window.captureTrace.overlay?.querySelectorAll("span") ?? [])].flatMap((element) =>
      element.textContent === number && element.parentElement
        ? [getComputedStyle(element.parentElement).borderTopColor]
        : []), String(own.n)), matches([yellow]))).toEqual([yellow])
  await saved.getByRole("button", { name: /jelölés képe/ }).click()
  const restored = page.getByRole("dialog").getByRole("img", { name: "A megjelölt HTML-oldal" })
  const src = await restored.getAttribute("src")
  if (!src) throw new Error("Missing reopened crop")
  expect(await mediaBytes(page, src)).toEqual(before)
  console.log(`Row capture: ${String(before.length)} bytes, SHA-256 ${hash(before)}, typed 0123456789, frame messages 0`)
  await recordPicture(page, "html-saved.png")
})

test("leaves the saved marks out of the picture while the page paints slowly", async ({ chromePage: page, desk }) => {
  await openReview(page, desk, "scroll")
  const iframe = pane(page, "a")
  const frame = iframe.contentFrame()
  await enableDrawing(page, iframe)
  const [badge] = await frame.locator("html").evaluate(() =>
    [...(window.captureTrace.overlay?.querySelectorAll("span") ?? [])].map((element) => {
      const { left, top, height } = element.getBoundingClientRect()
      return [Math.round(left + 4), Math.round(top + height / 2)] as const
    }))
  if (!badge) throw new Error("Missing saved mark")
  // Rastering these layers takes longer than two animation frames.
  await frame.locator("body").evaluate((body) => {
    const slow = document.createElement("div")
    slow.style.cssText = "position:fixed;inset:50% 0 0;pointer-events:none"
    body.append(slow)
    let step = 0
    const paint = () => {
      step += 1
      slow.style.background = Array.from({ length: 320 }, (_, layer) =>
        `radial-gradient(circle at ${String((step + layer * 7) % 100)}% 50%, rgb(0 99 99 / 5%), transparent ${String(20 + layer % 60)}%)`).join()
      requestAnimationFrame(paint)
    }
    paint()
  })
  await frame.locator("h1").click()
  const picture = await previewBytes(preview(page))
  await test.info().attach("slow-page-picture", { body: picture, contentType: "image/png" })
  const [inPicture, background] = await pixelSamples(page, picture, [badge, [badge[0], badge[1] - 14]])
  expect(inPicture).toEqual(background)
})

// Page states that hide a new text in the frame's top left corner, or move it away from where it was put.
const hardToPaint = {
  "the page moves its fixed boxes with a transformed root": (root: HTMLElement | SVGElement) => {
    root.style.willChange = "transform"
    const space = document.createElement("div")
    space.style.height = "20000px"
    document.body.append(space)
    window.scrollTo(0, 12000)
  },
  "the page zooms its root": (root: HTMLElement | SVGElement) => { root.style.zoom = "3" },
  "the page indents every text out of sight": (root: HTMLElement | SVGElement) => { root.style.textIndent = "-9999px" },
}

for (const [state, arrange] of Object.entries(hardToPaint)) {
  test(`takes the picture when ${state}`, async ({ chromePage: page, desk }) => {
    await openReview(page, desk, "scroll")
    const iframe = pane(page, "a")
    await enableDrawing(page, iframe)
    await iframe.contentFrame().locator("html").evaluate(arrange)
    const { x, y, width, height } = await visibleBox(iframe)
    await page.mouse.click(x + width / 2, y + height / 2)
    await expect(preview(page)).toBeVisible()
  })
}

test("captures the second live cart pane and reopens its stored crop after reload", async ({ chromePage: page, desk }, info) => {
  await openReview(page, desk, "pair")
  const a = pane(page, "a")
  const b = pane(page, "b")
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  await expect(a).toHaveCSS("width", "390px")
  await expect(b).toHaveCSS("width", "390px")
  await enableDrawing(page, b)
  const target = b.contentFrame().locator("#row-apron [data-step='1']")
  await target.scrollIntoViewIfNeeded()
  const reference = await frameReference(b)
  const frameBox = await box(b)
  const targetBox = await box(target)
  await target.click()
  const before = await previewBytes(preview(page))
  await expectCartPicture(before, await reference(), info)
  await expectSelection(page, frameBox, targetBox)
  await expect(b.contentFrame().locator("#row-apron [data-quantity]")).toHaveText("1")
  await recordPicture(page, "html-two-pane-capture.png")
  await note(page).fill(noteText)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  const row = page.locator('[data-html-mark-side="b"]').filter({ hasText: noteText })
  await expect(row).toBeVisible()
  const saved = (await storedReview(page, desk.ids.pair)).markers.find((mark) => mark.sideId === "b")
  if (!saved?.picture) throw new Error("Missing saved second-pane crop")
  expect(await mediaBytes(page, saved.picture.src)).toEqual(before)
  // Opening the tab can resize the capture surface of the emulated review tab.
  const tabPromise = page.context().waitForEvent("page")
  await page.locator('[data-html-pane="b"]').getByRole("button", { name: /új fülön/ }).click()
  const tab = await tabPromise
  await expect(tab.getByRole("heading", { name: "Kosár (új nézet)" })).toBeVisible()
  expect(tab.url()).toBe(await b.getAttribute("src"))
  expect(new URL(tab.url()).origin).toBe(desk.htmlOrigin)
  await tab.close()
  await page.bringToFront()
  await page.reload()
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  await expect(a).toHaveCSS("width", "390px")
  await expect(b).toHaveCSS("width", "390px")
  await row.getByRole("button", { name: /jelölés képe/ }).click()
  const image = page.getByRole("dialog").getByRole("img", { name: "A megjelölt HTML-oldal" })
  const url = await image.getAttribute("src")
  if (!url) throw new Error("Missing reopened second-pane crop")
  expect(await mediaBytes(page, url)).toEqual(before)
  console.log(`Panes a=390 CSS px, b=390 CSS px, selected b, SHA-256 ${hash(before)}, ${String(before.length)} bytes`)
  await recordPicture(page, "html-two-pane-reload.png")
})

test("crops 585 device pixels from a 390 CSS pixel frame in Chrome at 150 percent", async ({ chromePage: page, desk }) => {
  await page.setViewportSize(options.zoomViewport)
  await openReview(page, desk, "scroll")
  await zoomTab(page, 1.5)
  expect(await rendered(page, () => page.evaluate(() => [innerWidth, devicePixelRatio]), matches([options.viewport.width, 1.5]))).toEqual([options.viewport.width, 1.5])
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  const iframe = pane(page, "a")
  await expect(iframe).toHaveCSS("width", "390px")
  const list = await scrollList(iframe)
  await enableDrawing(page, iframe)
  const row = list.getByText("20. termék", { exact: true })
  await row.scrollIntoViewIfNeeded()
  const frameBox = await visibleBox(iframe)
  const rowBox = await box(row)
  await row.click()
  await previewBytes(preview(page))
  await expect(preview(page)).toHaveJSProperty("naturalWidth", 585)
  await expectSelection(page, frameBox, rowBox)
  await recordPicture(page, "html-crop-150.png")
})

test("drags only the selected part of the summary and saves a picture from the enlarged variant", async ({ chromePage: page, desk }, info) => {
  await openReview(page, desk, "variants")
  await page.getByRole("button", { name: "Összesítő jobb oldalt nagyítása" }).click()
  const dialog = page.getByRole("dialog")
  expect(await rendered(page, () => page.evaluate(() => window.captureTrace.ready), value => value > 0)).toBeGreaterThan(0)
  await dialog.getByRole("button", { name: "390 px", exact: true }).click()
  const iframe = dialog.locator("iframe")
  await expect(iframe).toHaveCSS("width", "390px")
  await enableDrawing(page, iframe)
  const summary = iframe.contentFrame().locator("#summary")
  await summary.scrollIntoViewIfNeeded()
  const reference = await frameReference(iframe)
  const summaryBox = await box(summary)
  const x = summaryBox.x + 15
  const y = summaryBox.y + summaryBox.height - 42
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 120, y + 22, { steps: options.selectionSteps })
  await page.mouse.up()
  const bytes = await previewBytes(preview(page))
  await expectCartPicture(bytes, await reference(), info)
  const [offsetX, offsetY, selectedWidth, selectedHeight] = await selection(page)
  const cropSize = await preview(page).evaluate((element) => {
    if (!(element instanceof HTMLImageElement)) throw new Error("Missing variant crop")
    return { width: element.naturalWidth, height: element.naturalHeight }
  })
  const { down, up } = await iframe.contentFrame().locator("html").evaluate(() => ({
    down: window.captureTrace.down, up: window.captureTrace.up,
  }))
  if (!down || !up) throw new Error("Missing browser drag coordinates")
  if (offsetX === undefined || offsetY === undefined || selectedWidth === undefined || selectedHeight === undefined) {
    throw new Error("Missing variant selection")
  }
  const left = Math.round(offsetX * cropSize.width)
  const right = Math.round((offsetX + selectedWidth) * cropSize.width)
  expect(Math.abs(left - down.x)).toBeLessThanOrEqual(options.cropTolerancePx)
  expect(Math.abs(right - up.x)).toBeLessThanOrEqual(options.cropTolerancePx)
  expect(Math.abs(Math.round(offsetY * cropSize.height) - down.y)).toBeLessThanOrEqual(options.cropTolerancePx)
  expect(Math.abs(Math.round(selectedHeight * cropSize.height) - (up.y - down.y))).toBeLessThanOrEqual(options.cropTolerancePx)
  await recordPicture(page, "html-variant-crop.png")
  await note(page).fill(noteText)
  await dialog.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(dialog.getByRole("listitem").filter({ hasText: noteText })).toBeVisible()
  const mark = (await storedReview(page, desk.ids.variants)).markers.find((item) => item.note === noteText)
  expect(mark?.optionId).toBe("a")
  expect(mark?.w).toBeGreaterThan(0)
  expect(mark?.w).toBeLessThan(1)
  expect(mark?.h).toBeLessThan(1)
  if (!mark?.picture) throw new Error("Missing stored variant picture")
  expect(await mediaBytes(page, mark.picture.src)).toEqual(bytes)
})

for (const gesture of ["outside release", "browser cancellation"] as const) {
  test(`requests no picture after ${gesture}`, async ({ chromePage: page, desk }) => {
    await openReview(page, desk, "pair")
    await page.getByRole("button", { name: "390 px", exact: true }).click()
    const iframe = pane(page, "b")
    await enableDrawing(page, iframe)
    const root = iframe.contentFrame().locator("html")
    const target = await box(iframe.contentFrame().locator("#row-mug"))
    const frameBox = await box(iframe)
    const x = target.x + 30
    const y = target.y + 30
    if (gesture === "outside release") {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(frameBox.x - 12, y, { steps: options.cancelSteps })
      await page.mouse.up()
      await page.mouse.move(x, y)
    } else {
      const session = await page.context().newCDPSession(page)
      try {
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
        await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 40, y: y + 30 }] })
        await session.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] })
        expect(await rendered(root, () => root.evaluate(() => window.captureTrace.cancellations), matches(1))).toBe(1)
      } finally {
        await session.detach()
      }
    }
    // Both paints and their queued messages must settle while drawing is still on.
    await root.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) })
    }))
    await page.evaluate(() => new Promise<void>((resolve) => { requestAnimationFrame(() => { resolve() }) }))
    await expect(note(page)).toHaveCount(0)
    expect(await requests(page)).toBe(0)
    expect((await storedReview(page, desk.ids.pair)).markers).toEqual([])
    await root.press("Escape")
    await expect(start(page)).toBeFocused()
  })
}

test(`keeps the form reachable at ${String(options.shortViewport.height)} CSS pixels and resets yellow to blue after saving`, async ({ chromePage: page, desk }) => {
  await page.setViewportSize(options.shortViewport)
  await openReview(page, desk, "scroll")
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  const iframe = pane(page, "a")
  const list = await scrollList(iframe)
  await enableDrawing(page, iframe)
  const scroll = () => iframe.evaluate((element) => {
    let total = 0
    for (let node = element.parentElement; node; node = node.parentElement) total += node.scrollTop
    return total
  })
  const before = await scroll()
  await list.getByText("20. termék", { exact: true }).click()
  await previewBytes(preview(page))
  expect(await rendered(iframe, scroll, value => value > before)).toBeGreaterThan(before)
  const field = await box(note(page))
  const form = await box(page.locator("form").filter({ has: note(page) }))
  console.log(`${String(options.shortViewport.height)} CSS px viewport, scrollTop ${String(before)} to ${String(await scroll())}, form and field ${String(form.width)}/${String(field.width)} CSS px`)
  expect(field.x).toBeCloseTo(form.x, options.precision)
  expect(field.width).toBeCloseTo(form.width, options.precision)
  const swatches = page.getByRole("group", { name: "A jelölés színe" }).getByRole("button")
  await expect(swatches).toHaveCount(5)
  for (const control of [...await swatches.all(),
    page.getByRole("button", { name: "Mentés", exact: true }),
    page.getByRole("button", { name: "Mégse", exact: true })]) {
    await expect(control).toBeInViewport({ ratio: 1 })
  }
  await expect(swatches.and(page.locator('[aria-pressed="true"]'))).toHaveCount(1)
  await note(page).fill(noteText)
  await page.getByRole("button", { name: "Sárga", exact: true }).click()
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(note(page)).toHaveCount(0)
  await enableDrawing(page, iframe)
  await expect(page.getByRole("listitem").filter({ hasText: noteText })).toBeVisible()
  await list.getByText("19. termék", { exact: true }).click()
  await expect(swatches.and(page.locator('[aria-pressed="true"]'))).toHaveAccessibleName("Kék")
})

test("retains the entire note and resets yellow to blue when the selected HTML target changes", async ({ chromePage: page, desk }) => {
  await openReview(page, desk, "scroll")
  const frame = pane(page, "a")
  const draft = note(page)
  const pressed = page.getByRole("group", { name: "A jelölés színe" }).getByRole("button", { pressed: true })
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  const products = await scrollList(frame)
  await enableDrawing(page, frame)

  async function pick(label: string, count: number) {
    const row = products.getByText(label, { exact: true })
    await expect(row).toBeInViewport({ ratio: 1 })
    // The drawing hint moves the iframe. Capture the composed parent surface
    // before dispatching input so the row and its hit region agree.
    await test.info().attach(label, { body: await page.screenshot(), contentType: "image/png" })
    const crop = await box(frame)
    const target = await box(row)
    await row.click()
    expect(await rendered(page, () => requests(page), matches(count))).toBe(count)
    await previewBytes(preview(page))
    await expectSelection(page, crop, target)
    return selection(page)
  }

  const original = await pick("20. termék", 1)
  await expect(page.getByRole("button", { name: "Mégse", exact: true })).toBeInViewport({ ratio: 1 })
  await expect(frame.contentFrame().locator("desk-marks-layer")).toHaveCSS("opacity", "1")
  await draft.fill(noteText)
  await page.getByRole("button", { name: "Sárga", exact: true }).click()
  await expect(pressed).toHaveAccessibleName("Sárga")

  await draft.hover()
  await page.mouse.wheel(0, -options.viewport.height)
  expect(await pick("21. termék", 2)).not.toEqual(original)
  await expect(draft).toHaveValue(noteText)
  await expect(pressed).toHaveAccessibleName("Kék")
  await draft.press("Escape")
  await expect(draft).toHaveCount(0)
  await expect(start(page)).toBeFocused()
})

test("clips a partially visible target and omits the portion of the frame outside the screen", async ({ chromePage: page, desk }) => {
  await page.setViewportSize(options.mobileViewport)
  await openReview(page, desk, "anchors")
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  const iframe = pane(page, "a")
  await expect(iframe).toHaveCSS("width", "390px")
  await enableDrawing(page, iframe)
  const frame = iframe.contentFrame()
  await frame.locator("#vago").evaluate((element) => { window.scrollBy(0, element.getBoundingClientRect().top - 180) })
  const clipping = await box(frame.locator("#vago"))
  const target = frame.locator("#kilogo")
  const targetBounds = await box(target)
  const visible = await visibleBox(iframe)
  await target.click({ position: { x: 30, y: 30 } })
  await previewBytes(preview(page))
  const size = await preview(page).evaluate((element) => {
    if (!(element instanceof HTMLImageElement)) throw new Error("Missing clipped picture")
    return { width: element.naturalWidth, height: element.naturalHeight }
  })
  expect(size.width).toBeLessThan(options.mobileViewport.width)
  const left = Math.max(visible.x, targetBounds.x)
  const right = Math.min(visible.x + visible.width, targetBounds.x + targetBounds.width)
  await expectSelection(page, { x: Math.round(visible.x), y: Math.round(visible.y), ...size }, {
    x: left, y: targetBounds.y, width: right - left,
    height: clipping.y + clipping.height - targetBounds.y,
  })
})

for (const [target, background] of [
  ["#fejlec", [31, 41, 55, 255]],
  ["#ragados", [238, 242, 255, 255]],
] as const) {
  test(`keeps selection-time pixels and edges for ${target}`, async ({ chromePage: page, desk }) => {
    await openReview(page, desk, "anchors")
    await page.getByRole("button", { name: "390 px", exact: true }).click()
    const iframe = pane(page, "a")
    const frame = iframe.contentFrame()
    const element = frame.locator(target)
    await enableDrawing(page, iframe)
    await frame.locator("html").evaluate(() => { window.scrollTo(0, 180) })
    const bounds = await visibleBox(iframe)
    const area = await box(element)
    const expected = await frameReference(iframe)
    const right = Math.round(area.x + area.width) - Math.round(bounds.x)
    const bottom = Math.round(area.y + area.height) - Math.round(bounds.y)
    const points = [
      [right - 4, bottom - 4],
      [right - 4, bottom - 1], [right - 4, bottom],
      [right - 1, bottom - 4], [right, bottom - 4],
    ] as const
    await element.click()
    const before = await previewBytes(preview(page))
    const referencePixels = await pixelSamples(page, await expected(), points)
    const [inside, bottomEdge, below, rightEdge, beside] = await pixelSamples(page, before, points)
    expect([inside, bottomEdge, below, rightEdge, beside]).toEqual(referencePixels)
    expect(inside).toEqual(background)
    expect(bottomEdge).not.toEqual(below)
    expect(rightEdge).not.toEqual(beside)
    await frame.locator("html").evaluate(() => { window.scrollTo(0, 500) })
    await note(page).fill(noteText)
    await page.getByRole("button", { name: "Mentés", exact: true }).click()
    await expect(note(page)).toHaveCount(0)
    const mark = (await storedReview(page, desk.ids.anchors)).markers.find((item) => item.note === noteText)
    expect(mark?.anchor?.selector).toBe(target)
    if (!mark?.picture) throw new Error("Missing stored crop")
    expect(await mediaBytes(page, mark.picture.src)).toEqual(before)
  })
}
