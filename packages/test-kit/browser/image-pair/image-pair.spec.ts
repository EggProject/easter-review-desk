import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"
import {
  goldenFile,
  isImagePairGolden,
  type ImagePairGolden,
} from "./golden.ts"

const evidenceFolder = fileURLToPath(
  new URL("../../../../docs/evidence/issue-46/", import.meta.url)
)

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  return typeof entries.find(([key]) => key === "url")?.[1] === "string"
}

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
  size?: { width: number; height: number }
): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  if (size !== undefined) await page.setViewportSize(size)
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto(baseUrl + "/?review=" + encodeURIComponent(reviewId))
  await page.waitForSelector('[data-testid="image-pair-fixture"][data-ready="true"]', {
    timeout: 20000,
  })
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
  await page.mouse.move((fromX + toX) / 2, (fromY + toY) / 2, { steps: 4 })
  await page.mouse.move(toX, toY, { steps: 4 })
  await page.mouse.up()
}

async function dragOnImage(
  page: Page,
  image: Locator,
  from: { x: number; y: number },
  to: { x: number; y: number }
): Promise<void> {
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
  const left = Math.max(box.x + 4, visible.left + 4)
  const right = Math.min(box.x + box.width - 4, visible.right - 4)
  const top = Math.max(box.y + 4, visible.top + 4)
  const bottom = Math.min(box.y + box.height - 4, visible.bottom - 4)
  const pointX = (fraction: number) =>
    clamp(box.x + box.width * fraction, left, right)
  const pointY = (fraction: number) =>
    clamp(box.y + box.height * fraction, top, bottom)
  await dragScreen(
    page,
    pointX(from.x),
    pointY(from.y),
    pointX(to.x),
    pointY(to.y)
  )
}

function trackMarkWrites(page: Page): string[] {
  const writes: string[] = []
  page.on("request", (request) => {
    const method = request.method()
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return
    const path = new URL(request.url()).pathname
    if (/^\/api\/reviews\/[^/]+\/markers/.test(path)) {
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
  return page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-testid="image-draft-card"]')
    if (card === null) throw new Error("missing draft card")
    let node: Element | null = card.parentElement
    let viewTop = 0
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + 1) {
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
  })
}

async function scrollStickyContainer(page: Page, amount: number): Promise<number> {
  return page.evaluate((value) => {
    const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
    let node: Element | null = viewer
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + 1) {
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
  }, amount)
}

async function stickyViewportTop(page: Page): Promise<number> {
  return page.evaluate(() => {
    const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
    let node: Element | null = viewer
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + 1) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === "auto" || overflow === "scroll") {
          return node.getBoundingClientRect().top
        }
      }
      node = node.parentElement
    }
    return 0
  })
}

async function waitForImageDecoded(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const images = Array.from(document.querySelectorAll<HTMLImageElement>('[data-testid="image-layer"], [data-testid="image-shot"]'))
    return images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0)
  })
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

test("shows the three paired kinds side by side, stacked, with a movable divider, fade endpoints and difference", async ({
  page,
}) => {
  for (const reviewId of ["r-price", "r-checkout1", "r-cart"]) {
    await openReview(page, reviewId, { width: 1440, height: 900 })
    const reviewGolden = golden.reviews[reviewId]
    if (reviewGolden === undefined) throw new Error("missing review golden: " + reviewId)

    const labels = reviewGolden.labels
    await expect(sideImage(page, "a")).toHaveCount(1)
    await expect(sideImage(page, "b")).toHaveCount(1)
    for (const label of labels) {
      await expect(page.locator('[data-testid="image-views"]').getByText(label, { exact: true }).first()).toBeVisible()
    }
    if (reviewId === "r-price") {
      expect(await sourceOf(sideImage(page, "a"))).toBe(golden.scenes.default.sources[0])
      expect(await sourceOf(sideImage(page, "b"))).toBe(golden.scenes.default.sources[1])
    }
    const sideA = await boxOf(sideImage(page, "a"))
    const sideB = await boxOf(sideImage(page, "b"))
    expect(Math.abs(sideA.y - sideB.y), reviewId + " side tops").toBeLessThan(1)
    expect(sideB.x, reviewId + " side horizontal order").toBeGreaterThan(sideA.x + sideA.width - 1)

    await chooseView(page, "Egymás alatt")
    await expect(viewGroup(page).getByRole("button", { name: "Egymás alatt", exact: true })).toHaveAttribute("aria-pressed", "true")
    const stackA = await boxOf(sideImage(page, "a"))
    const stackB = await boxOf(sideImage(page, "b"))
    expect(Math.abs(stackA.x - stackB.x), reviewId + " stack lefts").toBeLessThan(1)
    expect(stackB.y, reviewId + " stack vertical order").toBeGreaterThan(stackA.y + stackA.height - 1)

    await chooseView(page, "Húzó")
    const slider = page.locator('[data-testid="image-drag-comparison"]')
    await expect(slider).toBeVisible()
    await expect(slider).toHaveAttribute("role", "slider")
    expect(await slider.getAttribute("aria-valuenow")).toBe("50")
    await expect(layerImage(page, "a")).toBeVisible()
    await expect(layerImage(page, "b")).toBeVisible()
    if (reviewId === "r-price") {
      expect(await sourceOf(layerImage(page, "a"))).toBe(golden.scenes.slider.sources[0])
      expect(await sourceOf(layerImage(page, "b"))).toBe(golden.scenes.slider.sources[1])
    }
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
    expect(value, reviewId + " dragged divider").toBeGreaterThan(60)
    expect(value).toBeLessThan(90)
    expect(
      await slider.locator('[data-slot="compare-slider-before"]').evaluate((element) => getComputedStyle(element).clipPath),
      reviewId + " before clip moves"
    ).not.toBe(beforeClip)
    expect(
      await slider.locator('[data-slot="compare-slider-after"]').evaluate((element) => getComputedStyle(element).clipPath),
      reviewId + " after clip moves"
    ).not.toBe(afterClip)
    const handleBox = await boxOf(slider.locator('[data-slot="compare-slider-handle"]'))
    expect(Math.abs(handleBox.x + handleBox.width / 2 - (sliderBox.x + sliderBox.width * value / 100))).toBeLessThan(4)

    await chooseView(page, "Áttűnés")
    const fadeSecond = layerImage(page, "b")
    await expect(fadeSecond).toHaveCSS("opacity", "0.5")
    const fadeSlider = page.locator(
      '[data-slot="slider"] input[type="range"]'
    )
    await fadeSlider.focus()
    await page.keyboard.press("Home")
    await expect(fadeSlider).toHaveAttribute("aria-valuenow", "0")
    await expect(fadeSecond).toHaveCSS("opacity", "0")
    await page.keyboard.press("End")
    await expect(fadeSlider).toHaveAttribute("aria-valuenow", "100")
    await expect(fadeSecond).toHaveCSS("opacity", "1")

    await chooseView(page, "Különbség")
    await expect(layerImage(page, "b")).toHaveCSS("mix-blend-mode", "difference")
    if (reviewId === "r-price") {
      expect(await sourceOf(layerImage(page, "a"))).toBe(golden.scenes.difference.sources[0])
      expect(await sourceOf(layerImage(page, "b"))).toBe(golden.scenes.difference.sources[1])
    }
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
  await openReview(page, "r-menu", { width: 1440, height: 900 })
  const reviewGolden = golden.reviews["r-menu"]
  if (reviewGolden === undefined) throw new Error("missing single review golden")
  await expect(viewGroup(page)).toHaveCount(0)
  await expect(sizeGroup(page)).toHaveCount(1)
  await expect(sideImage(page, "a")).toHaveCount(1)
  await expect(sideImage(page, "b")).toHaveCount(0)
  await expect(widthGroup(page).getByRole("button", { name: "390 px", exact: true })).toBeVisible()
  for (const name of ["Illesztés", "100%", "200%"]) {
    await expect(sizeGroup(page).getByRole("button", { name, exact: true })).toBeEnabled()
  }
  await expect(page.locator('[data-testid="image-views"]').getByText(reviewGolden.labels[0] ?? "", { exact: true })).toBeVisible()
})

test("switches widths, shows the 390 and 400 warning above the pictures, and clears the selected mark", async ({
  page,
}) => {
  await openReview(page, golden.warning.reviewId, { width: 1440, height: 900 })
  await expect(page.getByTestId("image-width-warning")).toHaveCount(0)
  await chooseWidth(page, golden.warning.width)
  const warning = page.getByTestId("image-width-warning")
  await expect(warning).toBeVisible()
  await expect(warning.getByText(golden.warning.title, { exact: true })).toBeVisible()
  await expect(
    warning.getByText(golden.warning.message, { exact: true })
  ).toBeVisible()
  const warningBox = await boxOf(warning)
  const imageBox = await boxOf(sideImage(page, "a"))
  expect(warningBox.y + warningBox.height).toBeLessThanOrEqual(imageBox.y + 1)
  expect(await sourceOf(sideImage(page, "a"))).toBe(golden.scenes.warning.sources[0])
  expect(await sourceOf(sideImage(page, "b"))).toBe(golden.scenes.warning.sources[1])
  await chooseWidth(page, 1440)
  await expect(page.getByTestId("image-width-warning")).toHaveCount(0)

  await openReview(page, "r-price", { width: 1440, height: 900 })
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
  await openReview(page, "r-price", { width: 1440, height: 900 })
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
  await openReview(page, "r-price", { width: golden.fit.windowWidth, height: 900 })
  const sideA = await boxOf(sideImage(page, "a"))
  const sideB = await boxOf(sideImage(page, "b"))
  expect(Math.abs(sideA.width - golden.fit.imageWidth)).toBeLessThan(0.5)
  expect(Math.abs(sideB.width - golden.fit.imageWidth)).toBeLessThan(0.5)
  expect(Math.abs(sideB.x - (sideA.x + sideA.width) - golden.fit.gap)).toBeLessThan(0.5)

  const pictureMetrics = await page.evaluate(() => {
    const views = document.querySelector<HTMLElement>('[data-testid="image-views"]')
    const viewport = views?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? null
    if (viewport === null) throw new Error("missing picture viewport")
    const rect = viewport.getBoundingClientRect()
    return {
      scrollHeight: viewport.scrollHeight,
      clientHeight: viewport.clientHeight,
      scrollWidth: viewport.scrollWidth,
      clientWidth: viewport.clientWidth,
      top: rect.top,
    }
  })
  expect(pictureMetrics.scrollHeight).toBeLessThanOrEqual(pictureMetrics.clientHeight + 1)

  const parentMetrics = await page.evaluate(() => {
    const viewer = document.querySelector<HTMLElement>('[data-testid="image-viewer"]')
    let node: Element | null = viewer?.parentElement ?? null
    while (node !== null && node !== document.documentElement) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight + 1) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === "auto" || overflow === "scroll") {
          return { scrollHeight: node.scrollHeight, clientHeight: node.clientHeight }
        }
      }
      node = node.parentElement
    }
    return null
  })
  expect(parentMetrics).not.toBeNull()
  if (parentMetrics === null) return
  expect(parentMetrics.scrollHeight).toBeGreaterThan(parentMetrics.clientHeight)

  await chooseWidth(page, 1440)
  await chooseSize(page, "100%")
  expect(Math.abs((await boxOf(sideImage(page, "a"))).width - 1440)).toBeLessThan(0.5)
  await chooseSize(page, "200%")
  expect(Math.abs((await boxOf(sideImage(page, "a"))).width - 2880)).toBeLessThan(0.5)
  const horizontal = await page.evaluate(() => {
    const views = document.querySelector<HTMLElement>('[data-testid="image-views"]')
    const viewport = views?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? null
    if (viewport === null) throw new Error("missing picture viewport")
    const before = viewport.scrollLeft
    viewport.scrollLeft = 200
    return {
      scrollWidth: viewport.scrollWidth,
      clientWidth: viewport.clientWidth,
      after: viewport.scrollLeft,
      before,
      scrollHeight: viewport.scrollHeight,
      clientHeight: viewport.clientHeight,
    }
  })
  expect(horizontal.scrollWidth).toBeGreaterThan(horizontal.clientWidth)
  expect(horizontal.after).toBeGreaterThan(0)
  expect(horizontal.scrollHeight).toBeLessThanOrEqual(horizontal.clientHeight + 1)
})

test("marks in side and stack views, locks the conflicting controls, and draws the planned green frame", async ({
  page,
}) => {
  await openReview(page, "r-price", { width: 1440, height: 900 })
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

  await clickControl(toggle)
  await dragOnImage(page, sideImage(page, "b"), { x: 0.3, y: 0.2 }, { x: 0.55, y: 0.35 })
  await expect(page.getByTestId("image-draft-card")).toBeVisible()
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await page.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  await expect(toggle).toHaveAttribute("aria-pressed", "false")

  await clickControl(toggle)
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await expect(visibility).toBeDisabled()
  await chooseView(page, "Egymás alatt")
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await expect(toggle).toBeEnabled()
  await expect(visibility).toBeEnabled()

  const mark = golden.scenes.markColor
  await clickControl(toggle)
  await dragOnImage(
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
})

test("saves a mark in the stacked view and shows its frame and exact note in the list", async ({
  page,
}) => {
  await openReview(page, "r-price", { width: 1440, height: 900 })
  await chooseView(page, "Egymás alatt")
  expect((await storedMarkers(page)).length).toBe(2)
  await clickControl(drawToggle(page))
  await dragOnImage(page, sideImage(page, "b"), { x: 0.2, y: 0.4 }, { x: 0.55, y: 0.52 })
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

  const frame = page.getByRole("button", { name: "3. jelölés, Utána", exact: true })
  await expect(frame).toBeVisible()
  const row = listOf(page).getByRole("listitem").filter({ hasText: note })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText("Te · Utána")
  await expect(row.locator('[data-slot="badge"]')).toHaveText("3")
  const imageBox = await boxOf(sideImage(page, "b"))
  await frame.scrollIntoViewIfNeeded()
  const frameBox = await boxOf(frame)
  expect(Math.abs((frameBox.x - imageBox.x) / imageBox.width - own.x)).toBeLessThan(0.005)
  expect(Math.abs((frameBox.y - imageBox.y) / imageBox.height - own.y)).toBeLessThan(0.005)
  expect(Math.abs(frameBox.width / imageBox.width - own.w)).toBeLessThan(0.005)
  expect(Math.abs(frameBox.height / imageBox.height - own.h)).toBeLessThan(0.005)
})

test("cancels a new draft in the paired viewer with zero writes and focus on Jelölés rajzolása", async ({
  page,
}) => {
  await openReview(page, "r-price", { width: 1440, height: 900 })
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
  await openReview(page, "r-difference", { width: 1440, height: 900 })
  await chooseView(page, "Különbség")
  const difference = page.getByTestId("image-difference")
  await expect(difference).toBeVisible()
  await waitForImageDecoded(page)
  await expect(layerImage(page, "b")).toHaveCSS("mix-blend-mode", "difference")
  const width = (await boxOf(layerImage(page, "a"))).width
  expect(Math.abs(width - golden.differenceTest.width)).toBeLessThan(0.5)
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

test("lays out the narrow 390 x 844 window with wrapped header and toolbar, side by side pictures and the decision panel below", async ({
  page,
}) => {
  await openReview(page, golden.narrow.reviewId, {
    width: golden.narrow.width,
    height: golden.narrow.height,
  })
  const headerRows = await page.evaluate(() => {
    const header = document.querySelector("header")
    if (header === null) return 0
    const tops = Array.from(header.children).map((child) => Math.round(child.getBoundingClientRect().top))
    return new Set(tops).size
  })
  expect(headerRows).toBeGreaterThan(1)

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
  expect(toolbarMetrics.scrollWidth).toBeLessThanOrEqual(toolbarMetrics.clientWidth + 1)

  const sideA = await boxOf(sideImage(page, "a"))
  const sideB = await boxOf(sideImage(page, "b"))
  expect(Math.abs(sideA.y - sideB.y)).toBeLessThan(1)
  expect(sideB.x).toBeGreaterThan(sideA.x + sideA.width - 1)
  for (const label of golden.scenes.narrow.labels ?? []) {
    await expect(page.locator('[data-testid="image-views"]').getByText(label, { exact: true }).first()).toBeVisible()
  }
  expect(await sourceOf(sideImage(page, "a"))).toBe(golden.scenes.narrow.sources[0])
  expect(await sourceOf(sideImage(page, "b"))).toBe(golden.scenes.narrow.sources[1])
  const decisionTab = page.getByRole("tab", { name: "Döntés", exact: true })
  await expect(decisionTab).toBeVisible()
  const panelBox = await boxOf(decisionTab)
  const imagesBottom = Math.max(sideA.y + sideA.height, sideB.y + sideB.height)
  expect(panelBox.y).toBeGreaterThanOrEqual(imagesBottom - 1)
})

test("keeps the mark form at the visible top and moves the picture only for a covered frame", async ({
  page,
}) => {
  const scenarios = [
    { name: "wide", size: { width: 1400, height: 900 } },
    { name: "narrow", size: { width: 390, height: 900 } },
  ] as const
  for (const scenario of scenarios) {
    await openReview(page, "r-price", scenario.size)
    await chooseView(page, "Egymás alatt")
    await expect(sideImage(page, "a")).toBeVisible()
    for (const scroll of [0, 300]) {
      await clickControl(drawToggle(page))
      await scrollStickyContainer(page, scroll)
      const viewTop = await stickyViewportTop(page)
      const imageBox = await boxOf(sideImage(page, "a"))
      const viewportHeight = scenario.size.height
      const fromY = Math.max(imageBox.y + 20, viewTop + 300)
      const toY = Math.min(imageBox.y + imageBox.height - 20, viewportHeight - 20)
      expect(toY - fromY, scenario.name + " drawable height at scroll " + String(scroll)).toBeGreaterThan(30)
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
      if (Math.abs(metrics.cardTop - metrics.viewTop) < 1.5) {
        expect(metrics.cardTop, scenario.name + " sticky top at scroll " + String(scroll)).toBeCloseTo(metrics.viewTop, 1)
      } else {
        expect(scenario.name, scenario.name + " only the narrow page top leaves the form below the top").toBe("narrow")
        expect(scroll).toBe(0)
        expect(metrics.cardTop, "form above the pictures").toBeGreaterThanOrEqual(metrics.viewTop)
        expect(metrics.cardTop, "form above the pictures").toBeLessThan(metrics.imageTop)
      }
      expect(Math.abs(metrics.imageTop - before), scenario.name + " picture still at scroll " + String(scroll)).toBeLessThan(1.5)
      await page.getByRole("button", { name: "Mégse", exact: true }).click()
      await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
      expect(Math.abs((await statsOfImage(page)) - before), scenario.name + " picture still on close").toBeLessThan(1.5)
    }

    await clickControl(drawToggle(page))
    await scrollStickyContainer(page, 0)
    const viewTop = await stickyViewportTop(page)
    const topImage = await boxOf(sideImage(page, "a"))
    const neededScroll = Math.max(0, topImage.y - viewTop - 20)
    await scrollStickyContainer(page, neededScroll)
    const shiftedImage = await boxOf(sideImage(page, "a"))
    const before = await statsOfImage(page)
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
    expect(Math.abs(metrics.cardTop - metrics.viewTop), scenario.name + " sticky top with covered frame").toBeLessThan(1.5)
    if (metrics.frameTop === null || metrics.formBottom === null) throw new Error("missing frame metrics")
    expect(metrics.frameTop, scenario.name + " frame under form").toBeGreaterThanOrEqual(metrics.formBottom + 15)
    expect(metrics.frameTop, scenario.name + " frame just under form").toBeLessThanOrEqual(metrics.formBottom + 17)
    expect(metrics.imageTop, scenario.name + " picture moves down").toBeGreaterThan(before + 5)
    await page.getByRole("button", { name: "Mégse", exact: true }).click()
    await expect(page.getByTestId("image-draft-card")).toHaveCount(0)
  }
})

async function statsOfImage(page: Page): Promise<number> {
  return boxOf(sideImage(page, "a")).then((box) => box.y)
}

test("writes the four evidence pictures at their named sizes", async ({ page }) => {
  await openReview(page, "r-price", { width: 2000, height: 900 })
  await expect(viewGroup(page)).toBeVisible()
  await expect(sizeGroup(page)).toBeVisible()
  await page.screenshot({ path: join(evidenceFolder, "pair-modes.png") })

  await openReview(page, golden.warning.reviewId, { width: 1400, height: 900 })
  await chooseWidth(page, golden.warning.width)
  await expect(page.getByTestId("image-width-warning")).toBeVisible()
  await page.screenshot({ path: join(evidenceFolder, "pair-width-warning.png") })

  await openReview(page, "r-price", { width: 1400, height: 900 })
  await chooseView(page, "Egymás alatt")
  await clickControl(drawToggle(page))
  await scrollStickyContainer(page, 0)
  const viewTop = await stickyViewportTop(page)
  const topImage = await boxOf(sideImage(page, "a"))
  await scrollStickyContainer(page, Math.max(0, topImage.y - viewTop - 20))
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
  expect(metrics.frameTop).toBeGreaterThanOrEqual(metrics.formBottom + 15)
  await page.screenshot({ path: join(evidenceFolder, "pair-sticky.png") })

  await openReview(page, golden.narrow.reviewId, {
    width: golden.narrow.width,
    height: golden.narrow.height,
  })
  const sideA = await boxOf(sideImage(page, "a"))
  const sideB = await boxOf(sideImage(page, "b"))
  expect(Math.abs(sideA.y - sideB.y)).toBeLessThan(1)
  await page.screenshot({ path: join(evidenceFolder, "pair-narrow.png") })
})
