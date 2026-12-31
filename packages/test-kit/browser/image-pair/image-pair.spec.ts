import { isServeLine } from "@easter-review-desk/browser-harness/guards"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { config } from "@easter-review-desk/browser-harness/config"
import { evidencePath, imagePair } from "./config.ts"
import { expect, type Locator, type Page, type Response, type Route } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { startService, type StartedService } from "@easter-review-desk/browser-harness/browser-harness"
import {
  goldenFile,
  isImagePairGolden,
  type ImagePairGolden,
} from "./golden.ts"

const evidenceFolder = evidencePath(imagePair)
const { viewport, drag, fade, layout, centered, sticky } = imagePair
const saveGlob = "**" + reviewsRoutes.saveMark.replace(":reviewId", "*")
const savePath = new RegExp("^" + reviewsRoutes.saveMark.replace(":reviewId", "[^/]+") + "$", "u")
const markerPathPattern = new RegExp("^" + reviewsRoutes.marker.replace(":reviewId", "[^/]+").replace(":markerId", "[^/]+") + "$", "u")
const standard = config.browser.viewport
const atWidth = (width: number) => ({ width, height: viewport.height })

interface StoredMarker {
  readonly id: string
  readonly n: number
  readonly author: string
  readonly note: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly color?: string
  readonly shape?: string
  readonly sideId?: string
  readonly width?: number
}

let service: StartedService | undefined
let baseUrl = ""
let golden: ImagePairGolden

function readField(value: unknown, name: string): unknown {
  if (typeof value !== "object" || value === null) {
    throw new Error("not an object while reading " + name)
  }
  const entry = Object.entries(value).find(([key]) => key === name)
  if (entry === undefined) throw new Error("missing field: " + name)
  return entry[1]
}

function readOptionalField(value: unknown, name: string): unknown {
  if (typeof value !== "object" || value === null) {
    throw new Error("not an object while reading " + name)
  }
  return Object.entries(value).find(([key]) => key === name)?.[1]
}

function readString(value: unknown, name: string): string {
  const field = readField(value, name)
  if (typeof field !== "string") throw new Error("field is not a string: " + name)
  return field
}

function readNumber(value: unknown, name: string): number {
  const field = readField(value, name)
  if (typeof field !== "number") throw new Error("field is not a number: " + name)
  return field
}

function readOptionalString(value: unknown, name: string): string | undefined {
  const field = readOptionalField(value, name)
  if (field === undefined) return undefined
  if (typeof field !== "string") throw new Error("field is not a string: " + name)
  return field
}

function readOptionalNumber(value: unknown, name: string): number | undefined {
  const field = readOptionalField(value, name)
  if (field === undefined) return undefined
  if (typeof field !== "number") throw new Error("field is not a number: " + name)
  return field
}

function parseMark(raw: unknown): StoredMarker {
  const color = readOptionalString(raw, "color")
  const shape = readOptionalString(raw, "shape")
  const sideId = readOptionalString(raw, "sideId")
  const width = readOptionalNumber(raw, "width")
  return {
    id: readString(raw, "id"),
    n: readNumber(raw, "n"),
    author: readString(raw, "author"),
    note: readString(raw, "note"),
    x: readNumber(raw, "x"),
    y: readNumber(raw, "y"),
    w: readNumber(raw, "w"),
    h: readNumber(raw, "h"),
    ...(color === undefined ? {} : { color }),
    ...(shape === undefined ? {} : { shape }),
    ...(sideId === undefined ? {} : { sideId }),
    ...(width === undefined ? {} : { width }),
  }
}

function parseMarkers(value: unknown): StoredMarker[] {
  const markers = readField(value, "markers")
  if (!Array.isArray(markers)) throw new Error("markers is not an array")
  return markers.map(parseMark)
}

test.beforeAll(async () => {
  service = await startService("packages/test-kit/browser/image-pair/serve.ts")
  if (!isServeLine(service.line)) {
    throw new Error("unexpected serve line: " + JSON.stringify(service.line))
  }
  baseUrl = service.line.url
  const value: unknown = JSON.parse(await readFile(goldenFile, "utf8"))
  if (!isImagePairGolden(value)) throw new Error("the image pair golden is invalid")
  golden = value
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service?.stop()
})

async function openReview(
  page: Page,
  reviewId: string,
  size?: { width: number; height: number },
  extraQuery?: string
): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  if (size !== undefined) {
    await page.setViewportSize(size)
    expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(size)
  }
  await page.emulateMedia({ colorScheme: imagePair.colorScheme })
  const eventsUrl = baseUrl + eventsRoutes.stream
  let event: string | undefined
  await page.unroute(eventsUrl)
  await page.route(eventsUrl, (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postData()
      if (!body) return route.fulfill({ status: 400 })
      event = "event: message\ndata: " + body + "\n\n"
      return route.fulfill({ status: 204 })
    }
    if (event === undefined) return route.continue()
    return route.fulfill({ contentType: "text/event-stream", body: event })
  })
  const suffix = extraQuery ? "&" + extraQuery : ""
  await page.goto(baseUrl + "/?review=" + encodeURIComponent(reviewId) + suffix)
  await page.waitForSelector('[data-testid="image-pair-fixture"][data-ready="true"]')
}

async function fixtureReviewId(page: Page): Promise<string> {
  const id = await page
    .getByTestId("image-pair-fixture")
    .getAttribute("data-review-id")
  if (id === null || id === "") throw new Error("missing fixture review id")
  return id
}

async function storedMarkers(page: Page): Promise<StoredMarker[]> {
  const response = await page.request.get(
    baseUrl + "/fixture/state/" + encodeURIComponent(await fixtureReviewId(page))
  )
  expect(response.status()).toBe(200)
  return parseMarkers(await response.json())
}

async function deleteAndRefresh(page: Page, button: Locator): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "DELETE" &&
        markerPathPattern.test(new URL(res.url()).pathname)
    ),
    button.click(),
  ])
  expect(response.ok()).toBe(true)
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-refresh")))
}

function viewGroup(page: Page): Locator {
  return page.getByRole("group", { name: "Nézet" })
}

function widthGroup(page: Page): Locator {
  return page.getByRole("group", { name: "Szélesség" })
}

function sizeGroup(page: Page): Locator {
  return page.getByRole("group", { name: "Méret" })
}

function drawToggle(page: Page): Locator {
  return page.getByRole("button", { name: "Jelölés rajzolása", exact: true })
}

function marksSwitch(page: Page): Locator {
  return page.getByRole("switch", { name: "Jelölések" })
}

function noteField(page: Page): Locator {
  return page.getByRole("textbox", { name: "Mit látsz itt?" })
}

function listOf(page: Page): Locator {
  return page.getByRole("region", { name: "Jelölések" })
}

function sideImage(page: Page, side: "a" | "b"): Locator {
  return page.locator(`[data-testid="image-shot"][data-side="${side}"]`)
}

function layerImage(page: Page, side: "a" | "b"): Locator {
  return page.locator(`[data-testid="image-layer"][data-side="${side}"]`)
}

async function boxOf(locator: Locator): Promise<{
  x: number
  y: number
  width: number
  height: number
}> {
  const box = await locator.boundingBox()
  if (box === null) throw new Error("missing bounding box")
  return box
}

async function clickControl(locator: Locator): Promise<void> {
  await locator.click()
  await locator.evaluate((element) => {
    if (element instanceof HTMLElement) element.blur()
  })
}

async function chooseView(page: Page, view: "Egymás mellett" | "Egymás alatt" | "Húzó" | "Áttűnés" | "Különbség"): Promise<void> {
  await clickControl(viewGroup(page).getByRole("button", { name: view, exact: true }))
}

async function chooseWidth(page: Page, width: number): Promise<void> {
  await clickControl(widthGroup(page).getByRole("button", { name: String(width) + " px", exact: true }))
}

async function chooseSize(page: Page, size: "Illesztés" | "100%" | "200%"): Promise<void> {
  await clickControl(sizeGroup(page).getByRole("button", { name: size, exact: true }))
}

async function dragScreen(
  page: Page,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): Promise<void> {
  await page.mouse.move(fromX, fromY)
  await page.mouse.down()
  await page.mouse.move((fromX + toX) / 2, (fromY + toY) / 2, { steps: drag.segmentSteps })
  await page.mouse.move(toX, toY, { steps: drag.segmentSteps })
  await page.mouse.up()
}

async function dragOnImage(
  page: Page,
  image: Locator,
  from: { x: number; y: number },
  to: { x: number; y: number }
): Promise<{ x: number; y: number; w: number; h: number }> {
  await image.scrollIntoViewIfNeeded()
  const box = await boxOf(image)
  const viewport = page.viewportSize()
  if (viewport === null) throw new Error("missing viewport")
  const visible = await image.evaluate((element) => {
    let left = 0
    let top = 0
    let right = window.innerWidth
    let bottom = window.innerHeight
    let node: Element | null = element.parentElement
    while (node !== null) {
      if (node instanceof HTMLElement) {
        const overflow = getComputedStyle(node)
        if (overflow.overflowX === "auto" || overflow.overflowX === "scroll" || overflow.overflowY === "auto" || overflow.overflowY === "scroll") {
          const ancestor = node.getBoundingClientRect()
          left = Math.max(left, ancestor.left)
          top = Math.max(top, ancestor.top)
          right = Math.min(right, ancestor.right)
          bottom = Math.min(bottom, ancestor.bottom)
        }
      }
      node = node.parentElement
    }
    return { left, top, right, bottom }
  })
  const clamp = (value: number, low: number, high: number) =>
    Math.min(Math.max(value, low), high)
  const left = Math.max(box.x + drag.insetPx, visible.left + drag.insetPx)
  const right = Math.min(box.x + box.width - drag.insetPx, visible.right - drag.insetPx)
  const top = Math.max(box.y + drag.insetPx, visible.top + drag.insetPx)
  const bottom = Math.min(box.y + box.height - drag.insetPx, visible.bottom - drag.insetPx)
  const pointX = (fraction: number) =>
    clamp(box.x + box.width * fraction, left, right)
  const pointY = (fraction: number) =>
    clamp(box.y + box.height * fraction, top, bottom)
  const fromX = pointX(from.x)
  const fromY = pointY(from.y)
  const toX = pointX(to.x)
  const toY = pointY(to.y)
  await dragScreen(page, fromX, fromY, toX, toY)
  const x = Math.min(fromX, toX)
  const y = Math.min(fromY, toY)
  const w = Math.abs(toX - fromX)
  const h = Math.abs(toY - fromY)
  return {
    x: (x - box.x) / box.width,
    y: (y - box.y) / box.height,
    w: w / box.width,
    h: h / box.height,
  }
}

const markWrites = new RegExp("^" + reviewsRoutes.saveMark.replace(":reviewId", "[^/]+"), "u")

function trackMarkWrites(page: Page): string[] {
  const writes: string[] = []
  page.on("request", (request) => {
    const method = request.method()
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return
    const path = new URL(request.url()).pathname
    if (markWrites.test(path)) {
      writes.push(method + " " + path)
    }
  })
  return writes
}

async function expectTooltip(
  page: Page,
  target: Locator,
  expected: string
): Promise<void> {
  await page.mouse.move(1, 1)
  await target.hover()
  const tooltip = page
    .locator('[data-slot="tooltip-content"]:visible')
    .filter({ hasText: expected })
  await expect(tooltip).toBeVisible()
  expect((await tooltip.textContent())?.trim()).toBe(expected)
  await page.mouse.move(1, 1)
  await expect(tooltip).toBeHidden()
}

async function stickyMetrics(page: Page): Promise<{
  readonly cardTop: number
  readonly viewTop: number
  readonly imageTop: number
  readonly frameTop: number | null
  readonly formBottom: number | null
}> {
  return page.evaluate((probe) => {
    const card = document.querySelector<HTMLElement>('[data-testid="image-draft-card"]')
    if (card === null) throw new Error("missing draft card")
    let node: Element | null = card.parentElement
    let viewTop = 0
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + probe.overflow) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === "auto" || overflow === "scroll") {
          viewTop = node.getBoundingClientRect().top
          break
        }
      }
      node = node.parentElement
    }
    const image = document.querySelector<HTMLElement>('[data-testid="image-shot"][data-side="a"]')
    const frame = document.querySelector<HTMLElement>("[data-mark-draft]")
    const cardBox = card.getBoundingClientRect()
    return {
      cardTop: cardBox.top,
      viewTop,
      imageTop: image === null ? 0 : image.getBoundingClientRect().top,
      frameTop: frame === null ? null : frame.getBoundingClientRect().top,
      formBottom: cardBox.bottom,
    }
  }, imagePair.scroll)
}

async function scrollStickyContainer(page: Page, amount: number): Promise<number> {
  return page.evaluate(({ probe, value }) => {
    const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
    let node: Element | null = viewer
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + probe.overflow) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === "auto" || overflow === "scroll") {
          node.scrollTop = value
          return node.scrollTop
        }
      }
      node = node.parentElement
    }
    window.scrollTo(0, value)
    return window.scrollY
  }, { probe: imagePair.scroll, value: amount })
}

async function scrollStickyContainerBy(page: Page, delta: number): Promise<number> {
  return page.evaluate(({ probe, step }) => {
    const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
    let node: Element | null = viewer
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + probe.overflow) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === "auto" || overflow === "scroll") {
          node.scrollTop += step
          return node.scrollTop
        }
      }
      node = node.parentElement
    }
    throw new Error("missing vertical scroller")
  }, { probe: imagePair.scroll, step: delta })
}

async function scrollStickyContainerToBottom(page: Page): Promise<void> {
  await page.evaluate((probe) => {
    const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
    let node: Element | null = viewer
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + probe.overflow) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === "auto" || overflow === "scroll") {
          node.scrollTop = node.scrollHeight
          return
        }
      }
      node = node.parentElement
    }
    throw new Error("missing vertical scroller")
  }, imagePair.scroll)
}

async function stickyBottomGap(page: Page): Promise<number> {
  return page.evaluate((probe) => {
    const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
    let node: Element | null = viewer
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + probe.overflow) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === "auto" || overflow === "scroll") {
          return node.scrollHeight - node.clientHeight - node.scrollTop
        }
      }
      node = node.parentElement
    }
    throw new Error("missing vertical scroller")
  }, imagePair.scroll)
}

async function stickyViewportTop(page: Page): Promise<number> {
  return page.evaluate((probe) => {
    const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
    let node: Element | null = viewer
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + probe.overflow) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === "auto" || overflow === "scroll") {
          return node.getBoundingClientRect().top
        }
      }
      node = node.parentElement
    }
    return 0
  }, imagePair.scroll)
}

async function waitForImageDecoded(page: Page): Promise<void> {
  await rendered(page, () => page.evaluate(() => {
    const images = Array.from(document.querySelectorAll<HTMLImageElement>('[data-testid="image-layer"], [data-testid="image-shot"]'))
    return images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0)
  }), Boolean)
}

async function sampledPixels(
  page: Page,
  locator: Locator,
  points: readonly { readonly x: number; readonly y: number }[]
): Promise<number[][]> {
  const box = await boxOf(locator)
  const buffer = await locator.screenshot()
  const dataUrl = "data:image/png;base64," + buffer.toString("base64")
  return page.evaluate(
    async ({ url, elementBox, samplePoints }) => {
      const image = new Image()
      image.src = url
      await image.decode()
      const canvas = document.createElement("canvas")
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext("2d")
      if (context === null) throw new Error("Missing canvas context")
      context.drawImage(image, 0, 0)
      return samplePoints.map((point) => {
        const px = Math.floor((point.x / elementBox.width) * image.naturalWidth)
        const py = Math.floor((point.y / elementBox.height) * image.naturalHeight)
        return Array.from(context.getImageData(px, py, 1, 1).data.slice(0, 3))
      })
    },
    { url: dataUrl, elementBox: box, samplePoints: points }
  )
}

async function sourceOf(locator: Locator): Promise<string> {
  return locator.evaluate((element) => {
    if (!(element instanceof HTMLImageElement)) throw new Error("not an image")
    return new URL(element.src).pathname
  })
}

async function naturalWidthOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    if (!(element instanceof HTMLImageElement)) throw new Error("not an image")
    return element.naturalWidth
  })
}

async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve()
        })
      })
  )
}

test("shows the three paired kinds side by side, stacked, with a movable divider, fade endpoints and difference", async ({
  page,
}) => {
  for (const reviewId of ["r-price", "r-checkout1", "r-cart"]) {
    await openReview(page, reviewId, standard)
    const reviewGolden = golden.reviews[reviewId]
    if (reviewGolden === undefined) throw new Error("missing review golden: " + reviewId)

    const labels = reviewGolden.labels
    await expect(sideImage(page, "a")).toHaveCount(1)
    await expect(sideImage(page, "b")).toHaveCount(1)
    await waitForImageDecoded(page)
    for (const label of labels) {
      await expect(page.locator('[data-testid="image-views"]').getByText(label, { exact: true }).first()).toBeVisible()
    }
    expect(await sourceOf(sideImage(page, "a"))).toBe(reviewGolden.sources[0])
    expect(await sourceOf(sideImage(page, "b"))).toBe(reviewGolden.sources[1])
    const sideA = await boxOf(sideImage(page, "a"))
    const sideB = await boxOf(sideImage(page, "b"))
    expect(Math.abs(sideA.y - sideB.y), reviewId + " side tops").toBeLessThan(layout.sideTop)
    expect(sideB.x, reviewId + " side horizontal order").toBeGreaterThan(sideA.x + sideA.width - layout.sideOrder)

    await chooseView(page, "Egymás alatt")
    await expect(viewGroup(page).getByRole("button", { name: "Egymás alatt", exact: true })).toHaveAttribute("aria-pressed", "true")
    await waitForImageDecoded(page)
    expect(await sourceOf(sideImage(page, "a"))).toBe(reviewGolden.sources[0])
    expect(await sourceOf(sideImage(page, "b"))).toBe(reviewGolden.sources[1])
    const stackA = await boxOf(sideImage(page, "a"))
    const stackB = await boxOf(sideImage(page, "b"))
    expect(Math.abs(stackA.x - stackB.x), reviewId + " stack lefts").toBeLessThan(layout.stackLeft)
    expect(stackB.y, reviewId + " stack vertical order").toBeGreaterThan(stackA.y + stackA.height - layout.stackOrder)

    await chooseView(page, "Húzó")
    const slider = page.locator('[data-testid="image-drag-comparison"]')
    await expect(slider).toBeVisible()
    await expect(slider).toHaveAttribute("role", "slider")
    expect(await slider.getAttribute("aria-valuenow")).toBe("50")
    await expect(layerImage(page, "a")).toBeVisible()
    await expect(layerImage(page, "b")).toBeVisible()
    await waitForImageDecoded(page)
    expect(await sourceOf(layerImage(page, "a"))).toBe(reviewGolden.sources[0])
    expect(await sourceOf(layerImage(page, "b"))).toBe(reviewGolden.sources[1])
    const beforeClip = await slider
      .locator('[data-slot="compare-slider-before"]')
      .evaluate((element) => getComputedStyle(element).clipPath)
    const afterClip = await slider
      .locator('[data-slot="compare-slider-after"]')
      .evaluate((element) => getComputedStyle(element).clipPath)
    const sliderBox = await boxOf(slider)
    await dragScreen(
      page,
      sliderBox.x + sliderBox.width * 0.5,
      sliderBox.y + sliderBox.height * 0.5,
      sliderBox.x + sliderBox.width * 0.75,
      sliderBox.y + sliderBox.height * 0.5
    )
    const value = Number(await slider.getAttribute("aria-valuenow"))
    expect(value, reviewId + " dragged divider").toBeGreaterThan(drag.dividerMinPercent)
    expect(value).toBeLessThan(drag.dividerMaxPercent)
    expect(
      await slider.locator('[data-slot="compare-slider-before"]').evaluate((element) => getComputedStyle(element).clipPath),
      reviewId + " before clip moves"
    ).not.toBe(beforeClip)
    expect(
      await slider.locator('[data-slot="compare-slider-after"]').evaluate((element) => getComputedStyle(element).clipPath),
      reviewId + " after clip moves"
    ).not.toBe(afterClip)
    const handleBox = await boxOf(slider.locator('[data-slot="compare-slider-handle"]'))
    expect(Math.abs(handleBox.x + handleBox.width / 2 - (sliderBox.x + sliderBox.width * value / 100))).toBeLessThan(drag.handlePx)

    await chooseView(page, "Áttűnés")
    await waitForImageDecoded(page)
    expect(await sourceOf(layerImage(page, "a"))).toBe(reviewGolden.sources[0])
    expect(await sourceOf(layerImage(page, "b"))).toBe(reviewGolden.sources[1])
    const fadeFirst = layerImage(page, "a")
    const fadeSecond = layerImage(page, "b")
    await expect(fadeSecond).toHaveCSS("opacity", "0.5")
    const fadeSlider = page.locator(
      '[data-slot="slider"] input[type="range"]'
    )
    await fadeSlider.focus()
    await page.keyboard.press("Home")
    await expect(fadeSlider).toHaveAttribute("aria-valuenow", "0")
    await expect(fadeFirst).toHaveCSS("opacity", "1")
    await expect(fadeSecond).toHaveCSS("opacity", "0")
    if (reviewId === "r-checkout1") {
      const stage = page.locator('[data-testid="image-comparison"] > div.relative')
      const stageBox = await boxOf(stage)
      const scale = stageBox.width / 1440
      const [belowAtZero] = await sampledPixels(page, stage, [
        { x: 80 * scale, y: 550 * scale },
      ])
      if (belowAtZero === undefined) throw new Error("missing zero-fade pixel")
      const [r0, g0, b0] = belowAtZero
      if (r0 === undefined || g0 === undefined || b0 === undefined) {
        throw new Error("missing zero-fade RGB channels")
      }
      expect(g0 - r0).toBeGreaterThan(fade.greenOverRed)
      expect(g0 - b0).toBeGreaterThan(fade.greenOverBlue)
    }
    await page.keyboard.press("End")
    await expect(fadeSlider).toHaveAttribute("aria-valuenow", "100")
    await expect(fadeFirst).toHaveCSS("opacity", "0")
    await expect(fadeSecond).toHaveCSS("opacity", "1")
    if (reviewId === "r-checkout1") {
      const stage = page.locator('[data-testid="image-comparison"] > div.relative')
      const stageBox = await boxOf(stage)
      const scale = stageBox.width / 1440
      const [belowAtHundred] = await sampledPixels(page, stage, [
        { x: 80 * scale, y: 550 * scale },
      ])
      if (belowAtHundred === undefined) throw new Error("missing full-fade pixel")
      await test.info().attach("full-fade-background", {
        body: JSON.stringify(belowAtHundred), contentType: "application/json",
      })
      expect(belowAtHundred).toEqual(fade.backgroundRgb)
    }

    await chooseView(page, "Különbség")
    await waitForImageDecoded(page)
    await expect(layerImage(page, "b")).toHaveCSS("mix-blend-mode", "difference")
    expect(await sourceOf(layerImage(page, "a"))).toBe(reviewGolden.sources[0])
    expect(await sourceOf(layerImage(page, "b"))).toBe(reviewGolden.sources[1])
    await expect(page.locator('[data-testid="image-views"]')).toContainText("A fekete rész egyezik, a világos eltér.")
    if (reviewId === "r-checkout1") {
      await expect(page.locator('[data-testid="image-views"]')).toContainText(
        "A két kép magassága eltér, az alsó rész nem hasonlítható össze."
      )
    }
  }
})

test("shows the single image with its size controls and without pair view controls", async ({
  page,
}) => {
  await openReview(page, "r-menu", standard)
  const reviewGolden = golden.reviews["r-menu"]
  if (reviewGolden === undefined) throw new Error("missing single review golden")
  await expect(viewGroup(page)).toHaveCount(0)
  await expect(sizeGroup(page)).toHaveCount(1)
  await expect(sideImage(page, "a")).toHaveCount(1)
  await expect(sideImage(page, "b")).toHaveCount(0)
  await waitForImageDecoded(page)
  expect(await sourceOf(sideImage(page, "a"))).toBe(reviewGolden.sources[0])
  await expect(widthGroup(page).getByRole("button", { name: "390 px", exact: true })).toBeVisible()
  for (const name of ["Illesztés", "100%", "200%"]) {
    await expect(sizeGroup(page).getByRole("button", { name, exact: true })).toBeEnabled()
  }
  await expect(page.locator('[data-testid="image-views"]').getByText(reviewGolden.labels[0] ?? "", { exact: true })).toBeVisible()
})

test("switches widths, shows the 390 and 400 warning above the pictures, and clears the selected mark", async ({
  page,
}) => {
  await openReview(page, golden.warning.reviewId, standard)
  await expect(page.getByTestId("image-width-warning")).toHaveCount(0)
  await chooseWidth(page, golden.warning.width)
  await waitForImageDecoded(page)
  const warning = page.getByTestId("image-width-warning")
  await expect(warning).toBeVisible()
  await expect(warning.getByText(golden.warning.title, { exact: true })).toBeVisible()
  await expect(
    warning.getByText(golden.warning.message, { exact: true })
  ).toBeVisible()
  const warningBox = await boxOf(warning)
  const imageBox = await boxOf(sideImage(page, "a"))
  expect(warningBox.y + warningBox.height).toBeLessThanOrEqual(imageBox.y + layout.warningOverlap)
  for (const width of [standard.width, viewport.warning]) {
    await page.setViewportSize(atWidth(width))
    await nextFrame(page)
    const pairRow = await boxOf(page.getByTestId("image-side-by-side"))
    const fitted = Math.min(golden.warning.width, (pairRow.width - 16) / 2)
    if (width === viewport.warning) expect(fitted).toBeLessThan(golden.warning.width)
    for (const side of ["a", "b"] as const) {
      expect((await boxOf(sideImage(page, side))).width, "fitted width of side " + side).toBe(fitted)
    }
  }
  await page.setViewportSize(standard)
  expect(await sourceOf(sideImage(page, "a"))).toBe(golden.scenes.warning.sources[0])
  expect(await sourceOf(sideImage(page, "b"))).toBe(golden.scenes.warning.sources[1])
  await chooseWidth(page, 1440)
  await expect(page.getByTestId("image-width-warning")).toHaveCount(0)

  const [upload] = await Promise.all([
    page.waitForResponse((response) =>
      response.request().method() === "POST" && response.url() === baseUrl + reviewsRoutes.upload + "/"
    ),
    openReview(page, "r-measured-mismatch", atWidth(viewport.wide)),
  ])
  expect(upload.ok()).toBe(true)
  const uploaded: unknown = await upload.json()
  await expect(page.getByTestId("image-pair-fixture")).toHaveAttribute("data-review-id", readString(uploaded, "reviewId"))
  await chooseWidth(page, 390)
  await waitForImageDecoded(page)
  const measuredWarning = page.getByTestId("image-width-warning")
  await expect(measuredWarning).toBeVisible()
  await expect(measuredWarning.getByText("Szélesség eltér", { exact: true })).toBeVisible()
  await expect(
    measuredWarning.getByText("Megvalósítás: Jelölt szélesség: 390, mért szélesség: 400", {
      exact: true,
    })
  ).toBeVisible()
  expect(await naturalWidthOf(sideImage(page, "a"))).toBe(390)
  expect(await naturalWidthOf(sideImage(page, "b"))).toBe(400)
  expect(Math.abs((await boxOf(sideImage(page, "a"))).width - 390)).toBeLessThan(layout.imageWidth)
  expect(Math.abs((await boxOf(sideImage(page, "b"))).width - 390)).toBeLessThan(layout.imageWidth)
  await chooseSize(page, "100%")
  expect(Math.abs((await boxOf(sideImage(page, "a"))).width - 390)).toBeLessThan(layout.imageWidth)
  expect(Math.abs((await boxOf(sideImage(page, "b"))).width - 390)).toBeLessThan(layout.imageWidth)
  await chooseSize(page, "200%")
  expect(Math.abs((await boxOf(sideImage(page, "a"))).width - 780)).toBeLessThan(layout.imageWidth)
  expect(Math.abs((await boxOf(sideImage(page, "b"))).width - 780)).toBeLessThan(layout.imageWidth)
  for (const view of ["Húzó", "Áttűnés", "Különbség"] as const) {
    await chooseView(page, view)
    await waitForImageDecoded(page)
    await chooseSize(page, "100%")
    await rendered(page, async () =>
      Math.abs((await boxOf(layerImage(page, "a"))).width - 390) < layout.imageWidth &&
      Math.abs((await boxOf(layerImage(page, "b"))).width - 400) < layout.imageWidth, Boolean)
      expect(Math.abs((await boxOf(layerImage(page, "a"))).width - 390), view + " a at 100%").toBeLessThan(layout.imageWidth)
      expect(Math.abs((await boxOf(layerImage(page, "b"))).width - 400), view + " b at 100%").toBeLessThan(layout.imageWidth)

    await chooseSize(page, "200%")
    await rendered(page, async () =>
      Math.abs((await boxOf(layerImage(page, "a"))).width - 780) < layout.imageWidth &&
      Math.abs((await boxOf(layerImage(page, "b"))).width - 800) < layout.imageWidth, Boolean)
      expect(Math.abs((await boxOf(layerImage(page, "a"))).width - 780), view + " a at 200%").toBeLessThan(layout.imageWidth)
      expect(Math.abs((await boxOf(layerImage(page, "b"))).width - 800), view + " b at 200%").toBeLessThan(layout.imageWidth)

  }
  await chooseView(page, "Egymás mellett")
  await chooseSize(page, "Illesztés")
  await chooseWidth(page, 1440)
  await waitForImageDecoded(page)
  await expect(page.getByTestId("image-width-warning")).toHaveCount(0)
  expect(await naturalWidthOf(sideImage(page, "b"))).toBe(1440)

  await openReview(page, "r-price", standard)
  await expect(page.getByTestId("image-width-warning")).toHaveCount(0)
  const markerNote = "Az ár a név alól a kártya aljára került."
  const row = listOf(page).getByRole("button").filter({ hasText: markerNote })
  await expect(row).toHaveCount(1)
  await clickControl(row)
  await expect(page.locator('[aria-current="true"]')).toHaveCount(2)
  await chooseWidth(page, 768)
  await expect(sideImage(page, "a")).toHaveAttribute("src", "/api/media/picture-3.svg")
  await expect(sideImage(page, "b")).toHaveAttribute("src", "/api/media/picture-8.svg")
  await expect(page.locator('[aria-current="true"]')).toHaveCount(0)
  await chooseWidth(page, 390)
  await expect(page.locator('[aria-current="true"]')).toHaveCount(0)
})

test("shows every toolbar tooltip word for word and keeps the draw tooltip closed on focus", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  for (const [width, text] of Object.entries(golden.tooltips.widths)) {
    await expectTooltip(
      page,
      widthGroup(page).getByRole("button", { name: width + " px", exact: true }),
      text
    )
  }
  for (const [view, text] of Object.entries(golden.tooltips.views)) {
    const label = {
      side: "Egymás mellett",
      stack: "Egymás alatt",
      slider: "Húzó",
      fade: "Áttűnés",
      difference: "Különbség",
    }[view]
    if (label === undefined) throw new Error("missing view label: " + view)
    await expectTooltip(
      page,
      viewGroup(page).getByRole("button", { name: label, exact: true }),
      text
    )
  }
  for (const [size, text] of Object.entries(golden.tooltips.sizes)) {
    const label = { fit: "Illesztés", "100": "100%", "200": "200%" }[size]
    if (label === undefined) throw new Error("missing size label: " + size)
    await expectTooltip(
      page,
      sizeGroup(page).getByRole("button", { name: label, exact: true }),
      text
    )
  }
  await expectTooltip(page, marksSwitch(page), golden.tooltips.visibility)
  const toggle = drawToggle(page)
  await expectTooltip(page, toggle, golden.tooltips.drawing)
  await page.mouse.move(1, 1)
  await toggle.focus()
  await expect(toggle).toBeFocused()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve()
          })
        })
      })
  )
  await expect(page.locator('[data-slot="tooltip-content"]:visible')).toHaveCount(0)
})

test("fits two 390 pixel pictures with a 16 pixel gap at 2000 pixels and scrolls only the parent vertically", async ({
  page,
}) => {
  await openReview(page, "r-price", atWidth(golden.fit.windowWidth))
  await waitForImageDecoded(page)
  const sideA = await boxOf(sideImage(page, "a"))
  const sideB = await boxOf(sideImage(page, "b"))
  expect(Math.abs(sideA.width - golden.fit.imageWidth)).toBeLessThan(layout.fitWidth)
  expect(Math.abs(sideB.width - golden.fit.imageWidth)).toBeLessThan(layout.fitWidth)
  expect(Math.abs(sideB.x - (sideA.x + sideA.width) - golden.fit.gap)).toBeLessThan(layout.fitGap)

  const scrollAudit = await page.evaluate((probe) => {
    const image = document.querySelector<HTMLElement>('[data-testid="image-shot"][data-side="a"]')
    const views = document.querySelector<HTMLElement>('[data-testid="image-views"]')
    const pictureViewport = views?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? null
    if (image === null || pictureViewport === null) {
      throw new Error("missing picture or picture viewport")
    }
    const verticalScrollParents: HTMLElement[] = []
    let node: Element | null = image.parentElement
    while (node !== null) {
      if (node instanceof HTMLElement) {
        const overflow = getComputedStyle(node).overflowY
        if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight + probe.overflow) {
          verticalScrollParents.push(node)
        }
      }
      node = node.parentElement
    }
    pictureViewport.scrollTop = probe.pictureY
    const pictureViewportScrollTop = pictureViewport.scrollTop
    const singleParent = verticalScrollParents[0] ?? null
    const imageTopBefore = image.getBoundingClientRect().top
    let imageTopAfter = imageTopBefore
    let parentScrollAfter = 0
    if (singleParent !== null) {
      singleParent.scrollTop = probe.parentY
      parentScrollAfter = singleParent.scrollTop
      imageTopAfter = image.getBoundingClientRect().top
      singleParent.scrollTop = 0
    }
    return {
      verticalScrollParentCount: verticalScrollParents.length,
      pictureScrollHeight: pictureViewport.scrollHeight,
      pictureClientHeight: pictureViewport.clientHeight,
      pictureViewportScrollTop,
      pictureViewportScrollTopAfterParent: pictureViewport.scrollTop,
      parentScrollAfter,
      imageShiftOnParentScroll: imageTopBefore - imageTopAfter,
    }
  }, imagePair.scroll)
  expect(scrollAudit.verticalScrollParentCount).toBe(1)
  expect(scrollAudit.pictureScrollHeight).toBeLessThanOrEqual(scrollAudit.pictureClientHeight + imagePair.scroll.overflow)
  expect(scrollAudit.pictureViewportScrollTop).toBe(0)
  expect(scrollAudit.pictureViewportScrollTopAfterParent).toBe(0)
  expect(scrollAudit.parentScrollAfter).toBeGreaterThan(imagePair.scroll.parentMin)
  expect(scrollAudit.imageShiftOnParentScroll).toBeGreaterThan(imagePair.scroll.shiftMin)

  await chooseWidth(page, 1440)
  await waitForImageDecoded(page)
  await chooseSize(page, "100%")
  expect(Math.abs((await boxOf(sideImage(page, "a"))).width - 1440)).toBeLessThan(layout.imageWidth)
  await chooseSize(page, "200%")
  expect(Math.abs((await boxOf(sideImage(page, "a"))).width - 2880)).toBeLessThan(layout.imageWidth)
  const horizontal = await page.evaluate((probe) => {
    const image = document.querySelector<HTMLElement>('[data-testid="image-shot"][data-side="a"]')
    const views = document.querySelector<HTMLElement>('[data-testid="image-views"]')
    const viewport = views?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? null
    if (image === null || viewport === null) throw new Error("missing picture viewport")
    let verticalParentCount = 0
    let node: Element | null = image.parentElement
    while (node !== null) {
      if (node instanceof HTMLElement) {
        const overflow = getComputedStyle(node).overflowY
        if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight + probe.overflow) {
          verticalParentCount += 1
        }
      }
      node = node.parentElement
    }
    viewport.scrollLeft = probe.pictureX
    viewport.scrollTop = probe.pictureY
    return {
      verticalParentCount,
      scrollWidth: viewport.scrollWidth,
      clientWidth: viewport.clientWidth,
      afterLeft: viewport.scrollLeft,
      afterTop: viewport.scrollTop,
      scrollHeight: viewport.scrollHeight,
      clientHeight: viewport.clientHeight,
    }
  }, imagePair.scroll)
  expect(horizontal.verticalParentCount).toBe(1)
  expect(horizontal.scrollWidth).toBeGreaterThan(horizontal.clientWidth)
  expect(horizontal.afterLeft).toBeGreaterThan(0)
  expect(horizontal.afterTop).toBe(0)
  expect(horizontal.scrollHeight).toBeLessThanOrEqual(horizontal.clientHeight + imagePair.scroll.overflow)
})

test("marks in side and stack views, locks the conflicting controls, and draws the planned green frame", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  const toggle = drawToggle(page)
  const visibility = marksSwitch(page)
  await expect(toggle).toBeEnabled()
  await expect(visibility).toBeEnabled()

  await clickControl(visibility)
  await expect(visibility).toHaveAttribute("aria-checked", "false")
  await expect(toggle).toBeDisabled()
  await expect(page.getByRole("button", { name: "1. jelölés, Utána" })).toHaveCount(0)
  await clickControl(visibility)
  await expect(visibility).toHaveAttribute("aria-checked", "true")
  await expect(toggle).toBeEnabled()

  await chooseView(page, "Húzó")
  await expect(toggle).toBeDisabled()
  await expect(visibility).toBeDisabled()
  await expect(
    page.getByText("A jelölések az Egymás mellett és az Egymás alatt nézetben látszanak", {
      exact: true,
    })
  ).toBeVisible()
  await chooseView(page, "Egymás mellett")
  await expect(toggle).toBeEnabled()

  const mark = golden.scenes.markColor
  await clickControl(toggle)
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await expect(visibility).toBeDisabled()
  await sideImage(page, "b").evaluate((element) => {
    element.scrollIntoView({ block: "center" })
  })
  const refDrag = await dragOnImage(
    page,
    sideImage(page, "b"),
    { x: mark.from.x, y: mark.from.y },
    { x: mark.to.x, y: mark.to.y }
  )
  const form = page.getByTestId("image-draft-card")
  await expect(form).toBeVisible()
  await expect(noteField(page)).toBeFocused()
  await page.getByRole("button", { name: "Zöld", exact: true }).click()
  const draft = page.locator("[data-mark-draft]")
  await expect(draft).toBeVisible()
  await expect(draft).toHaveClass(/outline-mark-green/)
  const draftBox = await boxOf(draft)
  const sideBBox = await boxOf(sideImage(page, "b"))
  expect(Math.abs((draftBox.x - sideBBox.x) / sideBBox.width - refDrag.x)).toBeLessThan(drag.draftRatio)
  expect(Math.abs((draftBox.y - sideBBox.y) / sideBBox.height - refDrag.y)).toBeLessThan(drag.draftRatio)
  expect(Math.abs(draftBox.width / sideBBox.width - refDrag.w)).toBeLessThan(drag.draftRatio)
  expect(Math.abs(draftBox.height / sideBBox.height - refDrag.h)).toBeLessThan(drag.draftRatio)
  for (const name of ["320 px", "390 px", "768 px", "1280 px", "1440 px"]) {
    await expect(widthGroup(page).getByRole("button", { name, exact: true })).toBeDisabled()
  }
  for (const name of ["Egymás mellett", "Egymás alatt", "Húzó", "Áttűnés", "Különbség"]) {
    await expect(viewGroup(page).getByRole("button", { name, exact: true })).toBeDisabled()
  }
  await noteField(page).fill(mark.note)
  await expect(noteField(page)).toHaveValue(mark.note)
  await page.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(toggle).toHaveAttribute("aria-pressed", "false")

  await clickControl(toggle)
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await expect(visibility).toBeDisabled()
  await chooseView(page, "Egymás alatt")
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await expect(toggle).toBeEnabled()
  await expect(visibility).toBeEnabled()
  await clickControl(toggle)
  await dragOnImage(page, sideImage(page, "b"), { x: 0.3, y: 0.2 }, { x: 0.55, y: 0.35 })
  await expect(form).toBeVisible()
  await expect(draft).toBeVisible()
  await page.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
})

for (const [name, view] of [
  ["side by side", "Egymás mellett"],
  ["stacked", "Egymás alatt"],
] as const) {
  test(`keeps the place of a ${name} picture and takes a mark on it while its file is still loading`, async ({ page }) => {
    const release = Promise.withResolvers<undefined>()
    await page.route(`**${mediaPrefix}*`, async (route) => {
      await release.promise
      await route.continue()
    })
    await openReview(page, "r-price", standard)
    await chooseView(page, view)
    await expect(viewGroup(page).getByRole("button", { name: view, exact: true })).toHaveAttribute("aria-pressed", "true")
    await clickControl(drawToggle(page))
    await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "true")
    const image = sideImage(page, "b")
    await expect(image).toHaveJSProperty("complete", false)
    const loading = await boxOf(image)
    expect(loading.height).toBeGreaterThan(0)
    await dragOnImage(page, image, { x: 0.3, y: 0.2 }, { x: 0.55, y: 0.35 })
    await expect(page.locator("[data-mark-draft]")).toBeVisible()
    await expect(noteField(page)).toBeVisible()
    await expect(image).toHaveJSProperty("complete", false)

    release.resolve(undefined)
    await expect(image).toHaveJSProperty("complete", true)
    await expect(image).not.toHaveJSProperty("naturalWidth", 0)
    const loaded = await boxOf(image)
    expect({ width: loading.width, height: loading.height }, "size while loading").toEqual({ width: loaded.width, height: loaded.height })
  })
}

test("saves a mark in the stacked view and shows its frame and exact note in the list", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  await chooseView(page, "Egymás alatt")
  expect((await storedMarkers(page)).length).toBe(2)
  await clickControl(drawToggle(page))
  const dragged = await dragOnImage(
    page,
    sideImage(page, "b"),
    { x: 0.2, y: 0.4 },
    { x: 0.55, y: 0.52 }
  )
  const note = "A gomb melletti mező túl szűk."
  const noteBox = noteField(page)
  await expect(noteBox).toBeFocused()
  await noteBox.fill(note)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await expect(page.locator("[data-mark-draft]")).toHaveCount(0)

  const saved = await storedMarkers(page)
  expect(saved).toHaveLength(3)
  const own = saved.find((marker) => marker.author === "user")
  if (own === undefined) throw new Error("missing saved mark")
  expect(own.note).toBe(note)
  expect(own.sideId).toBe("b")
  expect(own.width).toBe(390)
  expect(Math.abs(own.x - dragged.x)).toBeLessThan(drag.savedRatio)
  expect(Math.abs(own.y - dragged.y)).toBeLessThan(drag.savedRatio)
  expect(Math.abs(own.w - dragged.w)).toBeLessThan(drag.savedRatio)
  expect(Math.abs(own.h - dragged.h)).toBeLessThan(drag.savedRatio)

  const frame = page.getByRole("button", { name: "3. jelölés, Utána", exact: true })
  await expect(frame).toBeVisible()
  const row = listOf(page).getByRole("listitem").filter({ hasText: note })
  await expect(row).toHaveCount(1)
  await expect(row.locator("span.wrap-anywhere")).toHaveText(note)
  await expect(row).toContainText("Te · Utána")
  await expect(row.locator('[data-slot="badge"]')).toHaveText("3")
  const imageBox = await boxOf(sideImage(page, "b"))
  await frame.scrollIntoViewIfNeeded()
  const frameBox = await boxOf(frame)
  expect(Math.abs((frameBox.x - imageBox.x) / imageBox.width - own.x)).toBeLessThan(drag.frameRatio)
  expect(Math.abs((frameBox.y - imageBox.y) / imageBox.height - own.y)).toBeLessThan(drag.frameRatio)
  expect(Math.abs(frameBox.width / imageBox.width - own.w)).toBeLessThan(drag.frameRatio)
  expect(Math.abs(frameBox.height / imageBox.height - own.h)).toBeLessThan(drag.frameRatio)
})

test("cancels a new draft in the paired viewer with zero writes and focus on Jelölés rajzolása", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  const before = await storedMarkers(page)
  const writes = trackMarkWrites(page)
  const toggle = drawToggle(page)
  await clickControl(toggle)
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.4 }, { x: 0.45, y: 0.5 })
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await noteField(page).fill("Eldobandó piszkozat.")
  await page.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(page.locator("[data-mark-draft]")).toHaveCount(0)
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await expect(toggle).toBeFocused()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve()
        })
      })
  )
  expect(writes).toEqual([])
  expect(await storedMarkers(page)).toEqual(before)
})

test("measures the black and white difference pixels at (16,16) and (0,0)", async ({
  page,
}) => {
  await openReview(page, "r-difference", standard)
  await chooseView(page, "Különbség")
  const difference = page.getByTestId("image-difference")
  await expect(difference).toBeVisible()
  await waitForImageDecoded(page)
  await expect(layerImage(page, "b")).toHaveCSS("mix-blend-mode", "difference")
  const width = (await boxOf(layerImage(page, "a"))).width
  expect(Math.abs(width - golden.differenceTest.width)).toBeLessThan(layout.differenceWidth)
  const changedCss = {
    x: golden.differenceTest.changed.x + 0.25,
    y: golden.differenceTest.changed.y + 0.25,
  }
  const controlCss = {
    x: golden.differenceTest.control.x + 0.25,
    y: golden.differenceTest.control.y + 0.25,
  }
  const pixels = await sampledPixels(page, difference, [changedCss, controlCss])
  const changed = pixels[0]
  const control = pixels[1]
  if (changed === undefined || control === undefined) throw new Error("missing sampled pixels")
  for (const channel of changed) {
    expect(channel).toBeGreaterThanOrEqual(golden.differenceTest.changedMin)
  }
  for (const channel of control) {
    expect(channel).toBeLessThanOrEqual(golden.differenceTest.controlMax)
  }
})

test("lights the unmatched strip of the wider picture in the difference view", async ({
  page,
}) => {
  await openReview(page, "r-measured-mismatch", standard)
  await chooseWidth(page, 390)
  await chooseView(page, "Különbség")
  await waitForImageDecoded(page)
  const difference = page.getByTestId("image-difference")
  await expect(difference).toBeVisible()
  await expect(layerImage(page, "b")).toHaveCSS("mix-blend-mode", "difference")
  const boxA = await boxOf(layerImage(page, "a"))
  const boxB = await boxOf(layerImage(page, "b"))
  expect(Math.abs(boxA.width - 390)).toBeLessThan(layout.imageWidth)
  expect(Math.abs(boxB.width - 400)).toBeLessThan(layout.imageWidth)
  const pixels = await sampledPixels(page, difference, [
    { x: boxA.width + (boxB.width - boxA.width) / 2, y: boxB.height / 2 },
    { x: boxA.width / 2, y: boxB.height / 2 },
  ])
  const strip = pixels[0]
  const common = pixels[1]
  if (strip === undefined || common === undefined) {
    throw new Error("missing sampled pixels")
  }
  for (const channel of strip) {
    expect(channel).toBeGreaterThanOrEqual(golden.differenceTest.changedMin)
  }
  for (const channel of common) {
    expect(channel).toBeLessThanOrEqual(golden.differenceTest.controlMax)
  }
})

async function holdNextMarkSave(page: Page): Promise<{
  readonly reached: Promise<void>
  readonly response: Promise<Response>
  release: () => Promise<void>
}> {
  let markReached!: () => void
  let releaseSave!: () => void
  const reached = new Promise<void>((resolve) => {
    markReached = resolve
  })
  const releasePromise = new Promise<void>((resolve) => {
    releaseSave = resolve
  })
  let held = false
  const handler = async (route: Route) => {
    if (held || route.request().method() !== "POST") {
      await route.continue()
      return
    }
    held = true
    const response = await route.fetch()
    markReached()
    await releasePromise
    await route.fulfill({ response })
  }
  await page.route(saveGlob, handler)
  const response = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      savePath.test(new URL(res.url()).pathname)
  )
  return {
    reached,
    response,
    async release() {
      releaseSave()
      await response
      await page.unroute(saveGlob, handler)
    },
  }
}

async function holdNextStateRefresh(page: Page): Promise<{
  readonly reached: Promise<void>
  release: () => Promise<void>
}> {
  let refreshReached!: () => void
  let releaseRefresh!: () => void
  const reached = new Promise<void>((resolve) => {
    refreshReached = resolve
  })
  const releasePromise = new Promise<void>((resolve) => {
    releaseRefresh = resolve
  })
  let held = false
  const handler = async (route: Route) => {
    if (held || route.request().method() !== "GET") {
      await route.continue()
      return
    }
    held = true
    const response = await route.fetch()
    refreshReached()
    await releasePromise
    await route.fulfill({ response })
  }
  await page.route("**/fixture/state/*", handler)
  const response = page.waitForResponse(
    (res) =>
      res.request().method() === "GET" &&
      /\/fixture\/state\/[^/]+$/.test(new URL(res.url()).pathname)
  )
  return {
    reached,
    async release() {
      releaseRefresh()
      await response
      await page.unroute("**/fixture/state/*", handler)
    },
  }
}

async function holdStateRefreshes(page: Page): Promise<{
  readonly reached: Promise<void>
  readonly second: Promise<undefined>
  readonly count: () => number
  release: () => Promise<void>
}> {
  const second = Promise.withResolvers<undefined>()
  let refreshReached!: () => void
  let releaseRefresh!: () => void
  const reached = new Promise<void>((resolve) => {
    refreshReached = resolve
  })
  const gate = new Promise<void>((resolve) => {
    releaseRefresh = resolve
  })
  let count = 0
  const finished: Promise<void>[] = []
  const handler = async (route: Route) => {
    if (route.request().method() !== "GET") {
      await route.continue()
      return
    }
    count += 1
    if (count === 2) second.resolve(undefined)
    const task = (async () => {
      const response = await route.fetch()
      refreshReached()
      await gate
      await route.fulfill({ response })
    })()
    finished.push(task)
    await task
  }
  await page.route("**/fixture/state/*", handler)
  return {
    reached,
    second: second.promise,
    count: () => count,
    async release() {
      releaseRefresh()
      await Promise.all(finished)
      await page.unroute("**/fixture/state/*", handler)
    },
  }
}

async function expectMarkFormLocked(page: Page, locked: boolean): Promise<void> {
  const card = page.getByTestId("image-draft-card")
  const note = noteField(page)
  const colors = card.getByRole("group", { name: "A jelölés színe" }).getByRole("button")
  const shapes = card.getByRole("group", { name: "A jelölés alakja" }).getByRole("button")
  const save = card.getByRole("button", { name: "Mentés", exact: true })
  expect(await colors.count()).toBeGreaterThan(1)
  expect(await shapes.count()).toBeGreaterThan(1)
  if (locked) {
    await expect(note).toBeDisabled()
    await expect(save).toBeDisabled()
    for (let index = 0; index < (await colors.count()); index += 1) {
      await expect(colors.nth(index)).toBeDisabled()
    }
    for (let index = 0; index < (await shapes.count()); index += 1) {
      await expect(shapes.nth(index)).toBeDisabled()
    }
  } else {
    await expect(note).toBeEnabled()
    await expect(save).toBeEnabled()
    for (let index = 0; index < (await colors.count()); index += 1) {
      await expect(colors.nth(index)).toBeEnabled()
    }
    for (let index = 0; index < (await shapes.count()); index += 1) {
      await expect(shapes.nth(index)).toBeEnabled()
    }
  }
}

test("guards against duplicate mark submits, locks the form while saving, and keeps a newer draft when a held save finishes", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  const writes = trackMarkWrites(page)
  const toggle = drawToggle(page)

  await clickControl(toggle)
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.2 }, { x: 0.5, y: 0.3 })
  await noteField(page).fill("Késleltetett jelölés.")
  const duplicateHold = await holdNextMarkSave(page)
  const save = page.getByRole("button", { name: "Mentés", exact: true })
  await save.click()
  await duplicateHold.reached
  await expectMarkFormLocked(page, true)
  await page.locator('[data-testid="image-draft-card"] form').evaluate((form) => {
    if (form instanceof HTMLFormElement) form.requestSubmit()
  })
  expect(writes).toHaveLength(1)
  await duplicateHold.release()
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await expect(toggle).toBeFocused()
  expect(writes).toHaveLength(1)
  expect(await storedMarkers(page)).toHaveLength(3)

  await clickControl(toggle)
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.35 }, { x: 0.5, y: 0.45 })
  await noteField(page).fill("Első piszkozat.")
  await expectMarkFormLocked(page, false)
  const cancelHold = await holdNextMarkSave(page)
  await save.click()
  await cancelHold.reached
  await page.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await clickControl(toggle)
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.5 }, { x: 0.5, y: 0.6 })
  await noteField(page).fill("Második piszkozat.")
  await cancelHold.release()
  await expect(page.getByRole("button", { name: "4. jelölés, Utána", exact: true })).toBeVisible()
  await expect(listOf(page).getByRole("listitem").filter({ hasText: "Első piszkozat." })).toBeVisible()
  await expect(page.getByTestId("image-draft-card")).toBeVisible()
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await expect(noteField(page)).toHaveValue("Második piszkozat.")
  await expectMarkFormLocked(page, false)
  await page.getByRole("button", { name: "Mégse", exact: true }).click()

  await clickControl(toggle)
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.2 }, { x: 0.45, y: 0.3 })
  await noteField(page).fill("Átrajzolt piszkozat.")
  const redrawHold = await holdNextMarkSave(page)
  await save.click()
  await redrawHold.reached
  const redrawn = await dragOnImage(
    page,
    sideImage(page, "b"),
    { x: 0.1, y: 0.6 },
    { x: 0.4, y: 0.7 }
  )
  await redrawHold.release()
  await expect(page.getByRole("button", { name: "5. jelölés, Utána", exact: true })).toBeVisible()
  await expect(listOf(page).getByRole("listitem").filter({ hasText: "Átrajzolt piszkozat." })).toBeVisible()
  await expect(page.getByTestId("image-draft-card")).toBeVisible()
  await expect(noteField(page)).toHaveValue("Átrajzolt piszkozat.")
  const draftBox = await boxOf(page.locator("[data-mark-draft]"))
  const sideBBox = await boxOf(sideImage(page, "b"))
  expect(Math.abs((draftBox.x - sideBBox.x) / sideBBox.width - redrawn.x)).toBeLessThan(drag.draftRatio)
  expect(Math.abs((draftBox.y - sideBBox.y) / sideBBox.height - redrawn.y)).toBeLessThan(drag.draftRatio)
  await page.getByRole("button", { name: "Mégse", exact: true }).click()
})

test("shows a red error toast, unlocks after refusal, and keeps the draft open when the server refuses a mark", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  await clickControl(drawToggle(page))
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.4 }, { x: 0.55, y: 0.52 })
  const note = "Újra menthető jelölés."
  await noteField(page).fill(note)

  await page.request.post(baseUrl + "/fixture/refuse-next-mark", {
    data: { status: 422, reason: "status" },
  })
  const refusalHold = await holdNextMarkSave(page)
  const save = page.getByRole("button", { name: "Mentés", exact: true })
  await save.click()
  await refusalHold.reached
  await expectMarkFormLocked(page, true)
  await refusalHold.release()
  const refusal = await refusalHold.response
  expect(refusal.status()).toBe(422)
  expect(await refusal.json()).toStrictEqual({ _tag: "Refused", reason: "status" })

  const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(errorToast).toBeVisible()
  await expect(errorToast.locator('[data-slot="toast-icon"] svg.text-destructive')).toBeVisible()
  await expect(errorToast.locator('[data-slot="toast-description"]')).toHaveText(
    "A tétel jelenlegi állapotában ez a művelet nem végezhető el."
  )
  await expect(page.getByTestId("image-draft-card")).toBeVisible()
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await expect(noteField(page)).toHaveValue(note)
  await expectMarkFormLocked(page, false)
  expect(await storedMarkers(page)).toHaveLength(2)

  await page.getByRole("button", { name: "Zöld", exact: true }).click()
  await page.getByRole("button", { name: "Kör", exact: true }).click()
  await save.click()
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await expect(page.locator("[data-mark-draft]")).toHaveCount(0)
  const stored = await storedMarkers(page)
  expect(stored).toHaveLength(3)
  const saved = stored.find((marker) => marker.author === "user")
  expect(saved?.note).toBe(note)
  expect(saved?.color).toBe("green")
  expect(saved?.shape).toBe("ellipse")
})

test("falls back to the HTTP status when a refused mark body is unreadable", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  await clickControl(drawToggle(page))
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.4 }, { x: 0.55, y: 0.52 })
  const note = "Olvashatatlan elutasítás után is megmaradó jelölés."
  await noteField(page).fill(note)

  await page.request.post(baseUrl + "/fixture/refuse-next-mark", {
    data: { status: 409, unreadable: true },
  })
  const [refusal] = await Promise.all([
    page.waitForResponse(saveGlob),
    page.getByRole("button", { name: "Mentés", exact: true }).click(),
  ])
  expect(refusal.status()).toBe(409)
  expect(await refusal.text()).toBe("not a refusal body")

  const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(errorToast).toBeVisible()
  await expect(errorToast.locator('[data-slot="toast-icon"] svg.text-destructive')).toBeVisible()
  await expect(errorToast.locator('[data-slot="toast-description"]')).toHaveText(
    "A kérés sikertelen (HTTP 409)."
  )
  await expect(page.getByTestId("image-draft-card")).toBeVisible()
  await expect(noteField(page)).toHaveValue(note)
  expect(await storedMarkers(page)).toHaveLength(2)
})

test("keeps one copy of a saved mark when a refreshed review delivers it before the save response", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  const toggle = drawToggle(page)
  await clickControl(toggle)
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.4 }, { x: 0.55, y: 0.52 })
  const note = "Frissítéssel érkező jelölés."
  await noteField(page).fill(note)

  const saveHold = await holdNextMarkSave(page)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await saveHold.reached

  await page.evaluate(() => {
    window.dispatchEvent(new Event("fixture-refresh"))
  })
  const frame = page.getByRole("button", { name: "3. jelölés, Utána", exact: true })
  const row = listOf(page).getByRole("listitem").filter({ hasText: note })
  await expect(frame).toHaveCount(1)
  await expect(row).toHaveCount(1)

  await saveHold.release()
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await expect(page.locator("[data-mark-draft]")).toHaveCount(0)
  await expect(toggle).toBeFocused()
  await expect(row).toHaveCount(1)
  await expect(frame).toHaveCount(1)
  await expect(row.locator("span.wrap-anywhere")).toHaveText(note)
  await expect(row.locator('[data-slot="badge"]')).toHaveText("3")
  expect(await storedMarkers(page)).toHaveLength(3)
})

test("keeps a deleted pair mark gone when its late save answer arrives", async ({ page }) => {
  await openReview(page, "r-price", standard)
  const fixture = page.getByTestId("image-pair-fixture")
  await clickControl(drawToggle(page))
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.4 }, { x: 0.55, y: 0.52 })
  const note = "A válasz előtt törölt jelölés."
  await noteField(page).fill(note)
  const save = await holdNextMarkSave(page)
  const frame = page.getByRole("button", { name: "3. jelölés, Utána", exact: true })
  const row = listOf(page).getByRole("listitem").filter({ hasText: note })
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  try {
    await save.reached
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-refresh")))
    await expect(fixture).toHaveAttribute("data-refresh-count", "1")
    await expect(row).toHaveCount(1)
    await expect(frame).toHaveCount(1)

    await deleteAndRefresh(page, row.getByRole("button", { name: "3. jelölés törlése", exact: true }))
    await expect(fixture).toHaveAttribute("data-refresh-count", "2")
    await expect(row).toHaveCount(0)
    await expect(frame).toHaveCount(0)
    expect((await storedMarkers(page)).some((marker) => marker.note === note)).toBe(false)

  } finally {
    await save.release()
  }
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await expect(row).toHaveCount(0)
  await expect(frame).toHaveCount(0)
})

test("retains a saved mark when a pre-save refresh resolves after the save and lets later edits and deletes through", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  const fixture = page.getByTestId("image-pair-fixture")
  await clickControl(drawToggle(page))
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.4 }, { x: 0.55, y: 0.52 })
  const note = "Előre olvasott frissítés utáni jelölés."
  await noteField(page).fill(note)

  const preSaveRefresh = await holdNextStateRefresh(page)
  await page.evaluate(() => {
    window.dispatchEvent(new Event("fixture-refresh"))
  })
  await preSaveRefresh.reached

  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  const frame = page.getByRole("button", { name: "3. jelölés, Utána", exact: true })
  const row = listOf(page).getByRole("listitem").filter({ hasText: note })
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await expect(frame).toBeVisible()
  await expect(row).toBeVisible()

  await preSaveRefresh.release()
  await expect(fixture).toHaveAttribute("data-refresh-count", "1")
  await expect(frame).toHaveCount(1)
  await expect(row).toHaveCount(1)

  await page.evaluate(() => {
    window.dispatchEvent(new Event("fixture-refresh"))
  })
  await expect(fixture).toHaveAttribute("data-refresh-count", "2")
  await expect(frame).toHaveCount(1)
  await expect(row).toHaveCount(1)

  await page.getByRole("button", { name: "3. jelölés szerkesztése", exact: true }).click()
  const editedNote = "Frissítés után szerkesztett jelölés."
  await page.getByRole("textbox", { name: "A 3. jelölés szövege" }).fill(editedNote)
  await listOf(page).getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(fixture).toHaveAttribute("data-refresh-count", "3")
  await expect(listOf(page).getByRole("listitem").filter({ hasText: editedNote })).toHaveCount(1)

  await deleteAndRefresh(page, page.getByRole("button", { name: "3. jelölés törlése", exact: true }))
  await expect(fixture).toHaveAttribute("data-refresh-count", "4")
  await expect(frame).toHaveCount(0)
  await expect(listOf(page).getByRole("listitem").filter({ hasText: editedNote })).toHaveCount(0)
})

test("drops a saved mark when it is deleted before a refresh carries it", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  const fixture = page.getByTestId("image-pair-fixture")
  await clickControl(drawToggle(page))
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.4 }, { x: 0.55, y: 0.52 })
  const note = "Mentés után azonnal törölt jelölés."
  await noteField(page).fill(note)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  const frame = page.getByRole("button", { name: "3. jelölés, Utána", exact: true })
  const row = listOf(page).getByRole("listitem").filter({ hasText: note })
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await expect(frame).toHaveCount(1)
  await expect(row).toHaveCount(1)

  const refreshes = await holdStateRefreshes(page)
  await deleteAndRefresh(page, page.getByRole("button", { name: "3. jelölés törlése", exact: true }))
  await refreshes.reached
  await page.evaluate(() => {
    window.dispatchEvent(new Event("fixture-refresh"))
  })
  await refreshes.second
  expect(refreshes.count()).toBe(2)
  await refreshes.release()
  await expect(fixture).toHaveAttribute("data-refresh-count", "2")
  await expect(frame).toHaveCount(0)
  await expect(row).toHaveCount(0)
  expect((await storedMarkers(page)).some((marker) => marker.author === "user")).toBe(false)
})

test("keeps a saved pair mark through a refused delete and stale refresh until a retry succeeds", async ({ page }) => {
  await openReview(page, "r-price", standard)
  const reviewId = encodeURIComponent(await fixtureReviewId(page))
  const fixture = page.getByTestId("image-pair-fixture")
  await clickControl(drawToggle(page))
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.4 }, { x: 0.55, y: 0.52 })
  const note = "Sikertelen törlés után megmaradó jelölés."
  await noteField(page).fill(note)
  const row = listOf(page).getByRole("listitem").filter({ hasText: note })
  const frame = page.getByRole("button", { name: "3. jelölés, Utána", exact: true })
  const deleteButton = row.getByRole("button", { name: "3. jelölés törlése", exact: true })
  const reason = "author"
  const deletePaths: string[] = []
  await page.route("**" + reviewsRoutes.marker.replace(":reviewId", encodeURIComponent(reviewId)).replace(":markerId", "*"), async (route) => {
    const request = route.request()
    if (request.method() === "DELETE") {
      deletePaths.push(new URL(request.url()).pathname)
      if (deletePaths.length === 1) {
        await route.fulfill({ status: 409, json: { _tag: "Refused", reason } })
        return
      }
    }
    await route.continue()
  })

  const staleRefresh = await holdNextStateRefresh(page)
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-refresh")))
  await staleRefresh.reached
  let markerPath: string
  try {
    await page.getByRole("button", { name: "Mentés", exact: true }).click()
    await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
    await expect(fixture).toHaveAttribute("data-refresh-count", "0")
    await expect(row).toHaveCount(1)
    await expect(frame).toHaveCount(1)
    const saved = (await storedMarkers(page)).find((marker) => marker.note === note)
    if (saved === undefined) throw new Error("missing the saved pair mark")
    markerPath = reviewsRoutes.marker.replace(":reviewId", encodeURIComponent(reviewId)).replace(":markerId", encodeURIComponent(saved.id))

    const [response] = await Promise.all([
      page.waitForResponse(
        (res) => res.request().method() === "DELETE" && new URL(res.url()).pathname === markerPath
      ),
      deleteButton.click(),
    ])
    expect(response.status()).toBe(409)
    expect(await response.json()).toStrictEqual({ _tag: "Refused", reason })
    expect(deletePaths).toEqual([markerPath])
    const toast = page.locator('[data-slot="toast"][data-type="error"]')
    await expect(toast.locator('[data-slot="toast-title"]')).toHaveText("A jelölés törlése nem sikerült")
    await expect(toast.locator('[data-slot="toast-description"]')).toHaveText(
      "Ezt a jelölést nem módosíthatod."
    )
    await expect(toast.locator('[data-slot="toast-icon"] svg.text-destructive')).toBeVisible()
  } finally {
    await staleRefresh.release()
  }
  await expect(fixture).toHaveAttribute("data-refresh-count", "1")
  await expect(row).toHaveCount(1)
  await expect(frame).toHaveCount(1)

  await deleteButton.click()
  await expect(row).toHaveCount(0)
  await expect(frame).toHaveCount(0)
  expect(deletePaths).toEqual([markerPath, markerPath])
  expect((await storedMarkers(page)).some((marker) => marker.note === note)).toBe(false)
})

test("lays out the narrow 390 x 844 window with wrapped header and toolbar, side by side pictures and the decision panel below", async ({
  page,
}) => {
  await openReview(page, golden.narrow.reviewId, {
    width: golden.narrow.width,
    height: golden.narrow.height,
  })
  await waitForImageDecoded(page)
  const headerRows = await page.evaluate(() => {
    const header = document.querySelector("header")
    if (header === null) return 0
    const tops = Array.from(header.children).map((child) => Math.round(child.getBoundingClientRect().top))
    return new Set(tops).size
  })
  expect(headerRows).toBeGreaterThan(1)
  const titleBox = await boxOf(page.locator("header h1"))
  const nav = page.getByRole("navigation", { name: "Várakozók közötti navigáció" })
  await expect(nav.getByRole("button", { name: "Előző váró" })).toBeVisible()
  await expect(nav.getByRole("button", { name: "Következő váró" })).toBeVisible()
  await expect(nav).toContainText(/\d+ \/ \d+/)
  const navBox = await boxOf(nav)
  expect(navBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height - layout.headerOverlap)

  const toolbarButtons = await page
    .locator('[data-testid="image-toolbar"] button')
    .evaluateAll((buttons) =>
      buttons
        .map((button) => button.getBoundingClientRect())
        .map((rect) => Math.round(rect.top))
    )
  expect(new Set(toolbarButtons).size).toBeGreaterThan(1)
  const toolbarMetrics = await page
    .locator('[data-testid="image-toolbar"]')
    .evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }))
  expect(toolbarMetrics.scrollWidth).toBeLessThanOrEqual(toolbarMetrics.clientWidth + layout.toolbarOverflow)

  const sideA = await boxOf(sideImage(page, "a"))
  const sideB = await boxOf(sideImage(page, "b"))
  expect(Math.abs(sideA.y - sideB.y)).toBeLessThan(layout.sideTop)
  expect(sideB.x).toBeGreaterThan(sideA.x + sideA.width - layout.sideOrder)
  for (const label of golden.scenes.narrow.labels ?? []) {
    await expect(page.locator('[data-testid="image-views"]').getByText(label, { exact: true }).first()).toBeVisible()
  }
  expect(await sourceOf(sideImage(page, "a"))).toBe(golden.scenes.narrow.sources[0])
  expect(await sourceOf(sideImage(page, "b"))).toBe(golden.scenes.narrow.sources[1])
  const decisionTab = page.getByRole("tab", { name: "Döntés", exact: true })
  await expect(decisionTab).toBeVisible()
  const panelBox = await boxOf(decisionTab)
  const imagesBottom = Math.max(sideA.y + sideA.height, sideB.y + sideB.height)
  expect(panelBox.y).toBeGreaterThanOrEqual(imagesBottom - layout.panelOverlap)
})

test("opens and closes the colour draft of the jeloles-szin scene with the prototype scroll geometry", async ({
  page,
}) => {
  await openReview(page, "r-price", standard)
  await waitForImageDecoded(page)
  await drawToggle(page).click()
  const after = sideImage(page, "b")
  await after.evaluate((element) => {
    element.scrollIntoView({ block: "center" })
  })
  await nextFrame(page)
  const read = () =>
    page.evaluate(() => {
      const image = document.querySelector<HTMLElement>('[data-testid="image-shot"][data-side="b"]')
      if (image === null) throw new Error("missing the Utána picture")
      let view = image.closest<HTMLElement>("[data-slot=scroll-area-viewport]")
      while (view !== null && view.scrollHeight <= view.clientHeight) {
        view = view.parentElement?.closest<HTMLElement>("[data-slot=scroll-area-viewport]") ?? null
      }
      if (view === null) throw new Error("missing the scrolled view")
      const card = document.querySelector<HTMLElement>('[data-testid="image-draft-card"]')
      const frame = document.querySelector<HTMLElement>("[data-mark-draft]")
      return {
        scrollTop: view.scrollTop,
        scrollHeight: view.scrollHeight,
        viewTop: view.getBoundingClientRect().top,
        imageTop: image.getBoundingClientRect().top,
        card: card === null ? null : card.getBoundingClientRect(),
        frameTop: frame === null ? null : frame.getBoundingClientRect().top,
      }
    })
  const before = await read()
  expect(before.scrollTop, "the centred picture scrolls the view").toBeGreaterThan(0)
  const box = await boxOf(after)
  await page.mouse.move(box.x + 0.1 * box.width, box.y + 0.5 * box.height)
  await page.mouse.down()
  await page.mouse.move(box.x + 0.62 * box.width, box.y + 0.58 * box.height, { steps: drag.centeredSteps })
  await page.mouse.up()
  await expect(page.getByTestId("image-draft-card")).toBeVisible()
  await page.getByRole("button", { name: "Zöld", exact: true }).click()
  await noteField(page).fill("Az ár és a gomb között kevés a hely.")
  await nextFrame(page)
  const open = await read()
  if (open.card === null || open.frameTop === null) throw new Error("missing the open draft")
  const room = open.card.height + 16
  expect(Math.abs(open.scrollHeight - before.scrollHeight - room), "the form takes its room in the scrolled view").toBeLessThanOrEqual(centered.heightError)
  expect(Math.abs(open.scrollTop - before.scrollTop - room), "the view scrolls by the room of the form").toBeLessThanOrEqual(centered.scrollError)
  expect(Math.abs(open.imageTop - before.imageTop), "the picture stays still on open").toBeLessThan(centered.imageDrift)
  expect(Math.abs(open.card.top - open.viewTop), "the form stands at the top of the view").toBeLessThan(centered.cardOffset)
  expect(open.frameTop, "the frame stays under the form").toBeGreaterThanOrEqual(open.card.bottom + 16)
  await page.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await nextFrame(page)
  const close = await read()
  expect(close.scrollHeight, "the room of the form goes on close").toBe(before.scrollHeight)
  expect(close.scrollTop, "the view scrolls back on close").toBe(before.scrollTop)
  expect(Math.abs(close.imageTop - before.imageTop), "the picture stays still on close").toBeLessThan(centered.imageDrift)
})

test("keeps the mark form at the visible top and moves the picture only for a covered frame", async ({
  page,
}) => {
  const scenarios = [
    { name: "wide", size: atWidth(viewport.desktop) },
    { name: "narrow", size: atWidth(viewport.mobile) },
  ] as const
  for (const scenario of scenarios) {
    await openReview(page, "r-price", scenario.size)
    const toolbar = page.getByTestId("image-toolbar")
    const narrow = scenario.name === "narrow"
    const startDrawing = async () => {
      if (!narrow) return clickControl(drawToggle(page))
      await toolbar.getByRole("button", { name: "Rajzolás", exact: true }).click()
      await expect(toolbar.getByRole("button", { name: "Mégse", exact: true })).toHaveAttribute("aria-pressed", "true")
    }
    const cancelDraft = page.getByTestId("image-draft-card").getByRole("button", { name: "Mégse", exact: true })
    const settings = page.getByRole("dialog", { name: "Képbeállítások" })
    if (narrow) {
      await toolbar.getByRole("button", { name: /Képbeállítások/ }).click()
      await expect(settings).toBeVisible()
    }
    await chooseView(page, "Egymás alatt")
    await expect(page.getByTestId("image-views")).toHaveAttribute("data-view", "stack")
    if (narrow) {
      await settings.getByRole("button", { name: "Kész", exact: true }).click()
      await expect(settings).toBeHidden()
      await expect(toolbar.getByRole("button", { name: /Egymás alatt/ })).toBeVisible()
    }
    await expect(sideImage(page, "a")).toBeVisible()
    await waitForImageDecoded(page)
    for (const scroll of [0, sticky.scrollY]) {
      await startDrawing()
      await scrollStickyContainer(page, scroll)
      const viewTop = await stickyViewportTop(page)
      const imageBox = await boxOf(sideImage(page, "a"))
      const viewportHeight = scenario.size.height
      const fromY = Math.max(imageBox.y + sticky.edgeInset, viewTop + sticky.drawStart)
      const toY = Math.min(imageBox.y + imageBox.height - sticky.edgeInset, viewportHeight - sticky.edgeInset)
      expect(toY - fromY, scenario.name + " drawable height at scroll " + String(scroll)).toBeGreaterThan(sticky.drawableMin)
      const before = await statsOfImage(page)
      await dragScreen(
        page,
        imageBox.x + imageBox.width * 0.1,
        fromY,
        imageBox.x + imageBox.width * 0.4,
        toY
      )
      await expect(page.getByTestId("image-draft-card")).toBeVisible()
      const metrics = await stickyMetrics(page)
      const toolbarBox = await boxOf(toolbar)
      expect(
        Math.abs(metrics.cardTop - Math.max(metrics.viewTop, toolbarBox.y + toolbarBox.height + 16)),
        scenario.name + " sticky top or right under the toolbar at scroll " + String(scroll)
      ).toBeLessThan(sticky.cardOffset)
      expect(Math.abs(metrics.imageTop - before), scenario.name + " picture still at scroll " + String(scroll)).toBeLessThan(sticky.imageDrift)
      await cancelDraft.click()
      await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
      expect(Math.abs((await statsOfImage(page)) - before), scenario.name + " picture still on close").toBeLessThan(sticky.imageDrift)
    }

    if (scenario.name === "wide") {
      const picture = sideImage(page, "a")
      const scrollHeight = () =>
        page.evaluate((probe) => {
          const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
          let node: Element | null = viewer
          while (node !== null && node !== document.documentElement) {
            if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + probe.overflow) {
              const overflow = getComputedStyle(node).overflowY
              if (overflow === "auto" || overflow === "scroll") return node.scrollHeight
            }
            node = node.parentElement
          }
          throw new Error("missing vertical scroller")
        }, imagePair.scroll)
      await scrollStickyContainer(page, 0)
      await nextFrame(page)
      const baseTop = (await boxOf(picture)).y
      const baseHeight = await scrollHeight()
      for (const offset of [12, 8, 4]) {
        await clickControl(drawToggle(page))
        await scrollStickyContainer(page, 0)
        const currentBox = await boxOf(picture)
        const frameTop = currentBox.y + offset
        await dragScreen(
          page,
          currentBox.x + currentBox.width * 0.1,
          frameTop,
          currentBox.x + currentBox.width * 0.5,
          frameTop + 70
        )
        await expect(page.getByTestId("image-draft-card")).toBeVisible()
        const metrics = await stickyMetrics(page)
        if (metrics.frameTop === null || metrics.formBottom === null) {
          throw new Error("missing covered frame metrics")
        }
        expect(Math.abs(metrics.cardTop - metrics.viewTop), "wide covered sticky top at offset " + String(offset)).toBeLessThan(sticky.cardOffset)
        expect(metrics.frameTop, "wide covered frame under form at offset " + String(offset)).toBeGreaterThanOrEqual(metrics.formBottom + 16 - sticky.frameGapError)
        expect(metrics.frameTop, "wide covered frame just under form at offset " + String(offset)).toBeLessThanOrEqual(metrics.formBottom + 16 + sticky.frameGapError)
        expect((await boxOf(picture)).y, "wide covered picture moves down at offset " + String(offset)).toBeGreaterThan(baseTop + sticky.coveredShiftMin)
        await page.getByRole("button", { name: "Mégse", exact: true }).click()
        await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
        await nextFrame(page)
        expect(
          Math.abs((await boxOf(picture)).y - baseTop),
          "wide covered picture returns to its place on close at offset " + String(offset)
        ).toBeLessThan(sticky.imageDrift)
        expect(await scrollHeight(), "wide form room goes on close at offset " + String(offset)).toBe(baseHeight)
      }

      await clickControl(drawToggle(page))
      await scrollStickyContainer(page, 0)
      const smallScrollBox = await boxOf(picture)
      await dragScreen(
        page,
        smallScrollBox.x + smallScrollBox.width * 0.1,
        smallScrollBox.y + 12,
        smallScrollBox.x + smallScrollBox.width * 0.5,
        smallScrollBox.y + 82
      )
      await expect(page.getByTestId("image-draft-card")).toBeVisible()
      await noteField(page).fill("Kis görgetések közbeni jegyzet.")
      let previousScrollImageTop = (await boxOf(picture)).y
      for (let step = 0; step < sticky.stepCount; step += 1) {
        await scrollStickyContainerBy(page, sticky.stepY)
        await nextFrame(page)
        await nextFrame(page)
        const nextImageTop = (await boxOf(picture)).y
        expect(
          nextImageTop,
          "wide covered draft advances on small scroll step " + String(step)
        ).toBeLessThan(previousScrollImageTop - sticky.stepShiftMin)
        previousScrollImageTop = nextImageTop
        const stepMetrics = await stickyMetrics(page)
        expect(
          Math.abs(stepMetrics.cardTop - stepMetrics.viewTop),
          "wide sticky top stays pinned during small scroll step " + String(step)
        ).toBeLessThan(sticky.cardOffset)
        await expect(noteField(page)).toHaveValue("Kis görgetések közbeni jegyzet.")
      }
      await page.getByRole("button", { name: "Mégse", exact: true }).click()
      await expect(page.getByTestId("image-draft-card")).toHaveCount(0)

      await scrollStickyContainer(page, 0)
      await nextFrame(page)
      expect(await scrollHeight(), "no room stays after scrolling a covered draft").toBe(baseHeight)
      await scrollStickyContainerToBottom(page)
      await nextFrame(page)
      await nextFrame(page)
      const bottomGap = await stickyBottomGap(page)
      expect(bottomGap, "single scroll reaches the bottom after closing a covered draft").toBeLessThanOrEqual(sticky.bottomGap)
      await scrollStickyContainer(page, 0)
      await nextFrame(page)
      expect(
        Math.abs((await boxOf(picture)).y - baseTop),
        "wide picture back at its place after a bottom scroll"
      ).toBeLessThan(sticky.imageDrift)

      for (const action of ["width", "view", "size"] as const) {
        await clickControl(drawToggle(page))
        await scrollStickyContainer(page, 0)
        const currentBox = await boxOf(picture)
        await dragScreen(
          page,
          currentBox.x + currentBox.width * 0.1,
          currentBox.y + 12,
          currentBox.x + currentBox.width * 0.5,
          currentBox.y + 82
        )
        await expect(page.getByTestId("image-draft-card")).toBeVisible()
        await page.getByRole("button", { name: "Mégse", exact: true }).click()
        await expect(page.getByTestId("image-draft-card")).toHaveCount(0)

        if (action === "width") {
          await chooseWidth(page, 768)
          await waitForImageDecoded(page)
          await chooseWidth(page, 390)
          await waitForImageDecoded(page)
        } else if (action === "view") {
          await chooseView(page, "Egymás mellett")
          await waitForImageDecoded(page)
          await chooseView(page, "Egymás alatt")
          await waitForImageDecoded(page)
        } else {
          await chooseSize(page, "100%")
          await chooseSize(page, "Illesztés")
        }
        await scrollStickyContainer(page, 0)
        await nextFrame(page)
        expect(
          Math.abs((await boxOf(picture)).y - baseTop),
          "wide picture at its place after a covered draft and switching " + action
        ).toBeLessThan(sticky.imageDrift)
        expect(await scrollHeight(), "wide scroll height after switching " + action).toBe(baseHeight)
      }
    }

    for (const side of ["a", "b"] as const) {
      const coveredImage = sideImage(page, side)
      await startDrawing()
      await scrollStickyContainer(page, 0)
      const viewTop = await stickyViewportTop(page)
      const topImage = await boxOf(coveredImage)
      const neededScroll = Math.max(0, topImage.y - viewTop - sticky.edgeInset)
      await scrollStickyContainer(page, neededScroll)
      const shiftedImage = await boxOf(coveredImage)
      const before = shiftedImage.y
      const frameTop = shiftedImage.y + 12
      await dragScreen(
        page,
        shiftedImage.x + shiftedImage.width * 0.1,
        frameTop,
        shiftedImage.x + shiftedImage.width * 0.5,
        frameTop + 70
      )
      await expect(page.getByTestId("image-draft-card")).toBeVisible()
      const metrics = await stickyMetrics(page)
      const coveredImageTop = (await boxOf(coveredImage)).y
      expect(
        Math.abs(metrics.cardTop - metrics.viewTop),
        scenario.name + " side " + side + " sticky top with covered frame"
      ).toBeLessThan(sticky.cardOffset)
      if (metrics.frameTop === null || metrics.formBottom === null) throw new Error("missing frame metrics")
      expect(metrics.frameTop, scenario.name + " side " + side + " frame under form").toBeGreaterThanOrEqual(metrics.formBottom + 16 - sticky.frameGapError)
      expect(metrics.frameTop, scenario.name + " side " + side + " frame just under form").toBeLessThanOrEqual(metrics.formBottom + 16 + sticky.frameGapError)
      expect(coveredImageTop, scenario.name + " side " + side + " picture moves down").toBeGreaterThan(before + sticky.sideShiftMin)
      const room = metrics.formBottom - metrics.cardTop + 16
      const openScroll = await scrollStickyContainerBy(page, 0)
      await cancelDraft.click()
      await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
      await nextFrame(page)
      const afterClose = (await boxOf(coveredImage)).y
      expect(
        Math.abs(afterClose - (coveredImageTop - Math.max(0, room - openScroll))),
        scenario.name + " side " + side + " covered picture stays still on close as far as the scroll gives back the form's room"
      ).toBeLessThan(sticky.imageDrift)
    }

    if (scenario.name === "narrow") {
      await startDrawing()
      await scrollStickyContainer(page, 0)
      const narrowImage = await boxOf(sideImage(page, "a"))
      const viewTop = await stickyViewportTop(page)
      const fromY = Math.max(narrowImage.y + sticky.edgeInset, viewTop + sticky.drawStart)
      await dragScreen(
        page,
        narrowImage.x + narrowImage.width * 0.1,
        fromY,
        narrowImage.x + narrowImage.width * 0.4,
        fromY + 70
      )
      const card = page.getByTestId("image-draft-card")
      await expect(card).toBeVisible()
      const decisionTab = page.getByRole("tab", { name: "Döntés", exact: true })
      await decisionTab.scrollIntoViewIfNeeded()
      await nextFrame(page)
      const cardBox = await boxOf(card)
      const viewerBox = await boxOf(page.getByTestId("image-viewer"))
      const decisionBox = await boxOf(decisionTab)
      expect(cardBox.y + cardBox.height, "narrow card bounded by viewer bottom").toBeLessThanOrEqual(viewerBox.y + viewerBox.height + sticky.cardOverflow)
      expect(cardBox.y + cardBox.height, "narrow card stays above decision panel").toBeLessThanOrEqual(decisionBox.y + sticky.cardOverflow)
      await cancelDraft.click()
      await expect(card).toHaveCount(0)
    }
  }

  await openReview(page, "r-price", atWidth(viewport.desktop), "nav=images")
  await chooseWidth(page, 768)
  await chooseView(page, "Egymás alatt")
  await waitForImageDecoded(page)
  await clickControl(drawToggle(page))
  await scrollStickyContainer(page, sticky.resizeScrollY)
  await nextFrame(page)
  const resizeImage = await boxOf(sideImage(page, "a"))
  await dragScreen(
    page,
    resizeImage.x + resizeImage.width * 0.1,
    resizeImage.y + resizeImage.height * 0.55,
    resizeImage.x + resizeImage.width * 0.4,
    resizeImage.y + resizeImage.height * 0.62
  )
  await expect(page.getByTestId("image-draft-card")).toBeVisible()
  const beforeResizeMetrics = await stickyMetrics(page)
  if (beforeResizeMetrics.frameTop === null || beforeResizeMetrics.formBottom === null) {
    throw new Error("missing pre-resize metrics")
  }
  expect(beforeResizeMetrics.frameTop).toBeGreaterThanOrEqual(beforeResizeMetrics.formBottom + 16 - sticky.frameGapError)
  await page.setViewportSize(atWidth(viewport.wrapped))
  await nextFrame(page)
  await nextFrame(page)
  const narrowedMetrics = await stickyMetrics(page)
  if (narrowedMetrics.frameTop === null || narrowedMetrics.formBottom === null) {
    throw new Error("missing narrowed metrics")
  }
  expect(Math.abs(narrowedMetrics.cardTop - narrowedMetrics.viewTop), "narrowed card sticky top").toBeLessThan(sticky.cardOffset)
  expect(narrowedMetrics.frameTop, "narrowed draft stays below wrapped form").toBeGreaterThanOrEqual(narrowedMetrics.formBottom + 16 - sticky.frameGapError)
  expect(narrowedMetrics.frameTop, "narrowed draft uncovered just below form").toBeLessThanOrEqual(narrowedMetrics.formBottom + 16 + sticky.frameGapError)
  await page.getByRole("button", { name: "Mégse", exact: true }).click()

  await page.setViewportSize(atWidth(viewport.desktop))
  await scrollStickyContainer(page, 0)
  await chooseSize(page, "200%")
  await nextFrame(page)
  await clickControl(drawToggle(page))
  const zoomImage = await boxOf(sideImage(page, "a"))
  await dragScreen(
    page,
    zoomImage.x + zoomImage.width * 0.1,
    zoomImage.y + 70,
    zoomImage.x + zoomImage.width * 0.3,
    zoomImage.y + 150
  )
  await expect(page.getByTestId("image-draft-card")).toBeVisible()
  const beforeZoomMetrics = await stickyMetrics(page)
  if (beforeZoomMetrics.frameTop === null || beforeZoomMetrics.formBottom === null) {
    throw new Error("missing pre-zoom metrics")
  }
  expect(beforeZoomMetrics.frameTop).toBeGreaterThanOrEqual(beforeZoomMetrics.formBottom + 16 - sticky.frameGapError)
  await sizeGroup(page)
    .getByRole("button", { name: "Illesztés", exact: true })
    .evaluate((button) => {
      if (button instanceof HTMLElement) button.focus({ preventScroll: true })
    })
  await page.keyboard.press("Enter")
  await nextFrame(page)
  const zoomedMetrics = await stickyMetrics(page)
  if (zoomedMetrics.frameTop === null || zoomedMetrics.formBottom === null) {
    throw new Error("missing zoomed metrics")
  }
  expect(zoomedMetrics.frameTop, "zoomed out draft stays below form").toBeGreaterThanOrEqual(zoomedMetrics.formBottom + 16 - sticky.frameGapError)
  expect(zoomedMetrics.frameTop, "zoomed out draft uncovered just below form").toBeLessThanOrEqual(zoomedMetrics.formBottom + 16 + sticky.frameGapError)
  await page.getByRole("button", { name: "Mégse", exact: true }).click()

  await scrollStickyContainer(page, sticky.navigationScrollY)
  await nextFrame(page)
  await page.getByRole("navigation", { name: "Várakozók közötti navigáció" }).getByRole("button", { name: "Előző váró" }).click()
  await expect(page.locator("header h1")).not.toHaveText("Termékkártya: az ár helye")
  await waitForImageDecoded(page)
  const scrollerTopAfterNav = await page.evaluate(() => {
    const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
    let node: Element | null = viewer
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === "auto" || overflow === "scroll") {
          return node.scrollTop
        }
      }
      node = node.parentElement
    }
    return 0
  })
  expect(scrollerTopAfterNav, "in-place navigation resets frame scroll state").toBe(0)
})

async function statsOfImage(page: Page): Promise<number> {
  return boxOf(sideImage(page, "a")).then((box) => box.y)
}

test("writes the four evidence pictures at their named sizes", async ({ page }) => {
  await openReview(page, "r-price", atWidth(viewport.wide))
  await waitForImageDecoded(page)
  await expect(viewGroup(page)).toBeVisible()
  await expect(sizeGroup(page)).toBeVisible()
  expect(await sourceOf(sideImage(page, "a"))).toBe(golden.scenes.default.sources[0])
  expect(await sourceOf(sideImage(page, "b"))).toBe(golden.scenes.default.sources[1])
  const modesA = await boxOf(sideImage(page, "a"))
  const modesB = await boxOf(sideImage(page, "b"))
  expect(Math.abs(modesA.width - golden.fit.imageWidth)).toBeLessThan(layout.fitWidth)
  expect(Math.abs(modesB.width - golden.fit.imageWidth)).toBeLessThan(layout.fitWidth)
  expect(Math.abs(modesB.x - (modesA.x + modesA.width) - golden.fit.gap)).toBeLessThan(layout.fitGap)
  await page.screenshot({ path: join(evidenceFolder, "pair-modes.png") })

  await openReview(page, golden.warning.reviewId, atWidth(viewport.desktop))
  await chooseWidth(page, golden.warning.width)
  await waitForImageDecoded(page)
  await expect(page.getByTestId("image-width-warning")).toBeVisible()
  await expect(page.getByTestId("image-width-warning")).toContainText(golden.warning.message)
  expect(await sourceOf(sideImage(page, "a"))).toBe(golden.scenes.warning.sources[0])
  expect(await sourceOf(sideImage(page, "b"))).toBe(golden.scenes.warning.sources[1])
  await page.screenshot({ path: join(evidenceFolder, "pair-width-warning.png") })

  await openReview(page, "r-price", atWidth(viewport.desktop))
  await chooseView(page, "Egymás alatt")
  await waitForImageDecoded(page)
  await clickControl(drawToggle(page))
  await scrollStickyContainer(page, 0)
  const viewTop = await stickyViewportTop(page)
  const topImage = await boxOf(sideImage(page, "a"))
  await scrollStickyContainer(page, Math.max(0, topImage.y - viewTop - sticky.edgeInset))
  const shiftedImage = await boxOf(sideImage(page, "a"))
  const frameTop = shiftedImage.y + 12
  await dragScreen(
    page,
    shiftedImage.x + shiftedImage.width * 0.1,
    frameTop,
    shiftedImage.x + shiftedImage.width * 0.5,
    frameTop + 70
  )
  await expect(page.getByTestId("image-draft-card")).toBeVisible()
  await noteField(page).fill("A kártya tetején kevés a hely.")
  const metrics = await stickyMetrics(page)
  if (metrics.frameTop === null || metrics.formBottom === null) throw new Error("missing frame metrics")
  expect(Math.abs(metrics.cardTop - metrics.viewTop)).toBeLessThan(sticky.cardOffset)
  expect(metrics.frameTop).toBeGreaterThanOrEqual(metrics.formBottom + 16 - sticky.frameGapError)
  expect(metrics.frameTop).toBeLessThanOrEqual(metrics.formBottom + 16 + sticky.frameGapError)
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await expect(noteField(page)).toHaveValue("A kártya tetején kevés a hely.")
  await page.screenshot({ path: join(evidenceFolder, "pair-sticky.png") })

  await openReview(page, golden.narrow.reviewId, {
    width: golden.narrow.width,
    height: golden.narrow.height,
  })
  await waitForImageDecoded(page)
  const nav = page.getByRole("navigation", { name: "Várakozók közötti navigáció" })
  await expect(nav.getByRole("button", { name: "Előző váró" })).toBeVisible()
  await expect(nav).toContainText(/\d+ \/ \d+/)
  const sideA = await boxOf(sideImage(page, "a"))
  const sideB = await boxOf(sideImage(page, "b"))
  expect(Math.abs(sideA.y - sideB.y)).toBeLessThan(layout.sideTop)
  expect(sideB.x).toBeGreaterThan(sideA.x + sideA.width - layout.sideOrder)
  expect(await sourceOf(sideImage(page, "a"))).toBe(golden.scenes.narrow.sources[0])
  expect(await sourceOf(sideImage(page, "b"))).toBe(golden.scenes.narrow.sources[1])
  await expect(page.getByRole("tab", { name: "Döntés", exact: true })).toBeVisible()
  await page.screenshot({ path: join(evidenceFolder, "pair-narrow.png") })
})
