import { isRecord, isServeLine } from "@easter-review-desk/browser-harness/guards"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { evidencePath, suite } from "./config.ts"
import { spawn } from "node:child_process"
import { mkdir, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type APIResponse, type Locator, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import type { Refused } from "@easter-review-desk/http-contract/reviews/responses"
import { startService, type StartedService } from "@easter-review-desk/browser-harness/browser-harness"

const evidenceFolder = evidencePath(suite.evidence)

interface StoredMarker {
  readonly id: string
  readonly n: number
  readonly author: string
  readonly note: string
  readonly optionId?: string
  readonly color?: string
  readonly shape?: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

interface StoredState {
  readonly markers: ReadonlyArray<StoredMarker>
}

interface RelativeBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

interface Rect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

let service: StartedService | undefined
let baseUrl = ""

test.beforeAll(async () => {
  service = await startService(
    "packages/test-kit/browser/image-variants/serve.ts"
  )
  if (!isServeLine(service.line)) {
    throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  }
  baseUrl = service.line.url
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service?.stop()
})

async function openGrid(
  page: Page,
  options: { width?: number; server?: boolean } = {}
): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: shared.rendering.colorScheme })
  await page.setViewportSize({ width: options.width ?? shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  if (options.server) {
    let event: string | undefined
    await page.context().route(baseUrl + eventsRoutes.stream, (route) => {
      if (route.request().method() === "PUT") {
        const body = route.request().postData()
        if (!body) return route.fulfill({ status: 400 })
        event = "event: message\ndata: " + body + "\n\n"
        return route.fulfill({ status: 204 })
      }
      if (event === undefined) return route.fulfill({ status: 204 })
      const body = event
      // Only explicit fixture reads should deliver further snapshots to the screen.
      event = undefined
      return route.fulfill({ contentType: "text/event-stream", body })
    })
  }
  const marks = options.server === true ? "&marks=server" : ""
  await page.goto(`${baseUrl}/?review=r-carousel${marks}`)
  await page.waitForSelector(
    '[data-testid="variants-fixture"][data-ready="true"]'
  )
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában: Ezt választom" })
  ).toBeVisible()
}

function readField(value: unknown, name: string): unknown {
  if (!isRecord(value)) throw new Error("not an object while reading " + name)
  const field = value[name]
  if (field === undefined) throw new Error("missing field: " + name)
  return field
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
  if (!isRecord(value)) throw new Error("not an object while reading " + name)
  const field = value[name]
  if (field === undefined) return undefined
  if (typeof field !== "string") throw new Error("field is not a string: " + name)
  return field
}

function parseMarker(raw: unknown): StoredMarker {
  const optionId = readOptionalString(raw, "optionId")
  const color = readOptionalString(raw, "color")
  const shape = readOptionalString(raw, "shape")
  return {
    id: readString(raw, "id"),
    n: readNumber(raw, "n"),
    author: readString(raw, "author"),
    note: readString(raw, "note"),
    ...(optionId === undefined ? {} : { optionId }),
    ...(color === undefined ? {} : { color }),
    ...(shape === undefined ? {} : { shape }),
    x: readNumber(raw, "x"),
    y: readNumber(raw, "y"),
    w: readNumber(raw, "w"),
    h: readNumber(raw, "h"),
  }
}

function parseState(value: unknown): StoredState {
  const markers = readField(value, "markers")
  if (!Array.isArray(markers)) throw new Error("markers is not an array")
  return { markers: markers.map(parseMarker) }
}

async function reviewIdOf(page: Page): Promise<string> {
  const id = await page
    .locator('[data-testid="variants-fixture"]')
    .getAttribute("data-review-id")
  if (id === null || id === "") throw new Error("missing fixture review id")
  return id
}

async function storedState(page: Page): Promise<StoredState> {
  const response = await page.request.get(
    `${baseUrl}/fixture/state/${encodeURIComponent(await reviewIdOf(page))}`
  )
  expect(response.status()).toBe(200)
  return parseState(await response.json())
}

async function withHeldResponse<A>(
  page: Page,
  url: string,
  method: "GET" | "POST",
  run: (received: Promise<APIResponse>) => Promise<A>
): Promise<A> {
  const received = Promise.withResolvers<APIResponse>()
  const release = Promise.withResolvers<undefined>()
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback()
    const response = route.fetch().catch(async (error: unknown) => {
      await route.abort()
      throw error
    })
    received.resolve(response)
    const upstream = await response
    await release.promise
    await route.fulfill({ response: upstream })
  })

  try {
    return await run(received.promise)
  } finally {
    release.resolve(undefined)
    await page.unrouteAll({ behavior: "wait" })
  }
}

async function requestRefresh(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-refresh")))
}

async function refreshReview(page: Page, count: number): Promise<void> {
  await requestRefresh(page)
  await expect(page.getByTestId("variants-fixture")).toHaveAttribute("data-snapshot-count", String(count))
}

type RefusalReason = Refused["reason"]

async function refuseNextSave(
  page: Page,
  reason: RefusalReason,
  count = 1
): Promise<void> {
  const response = await page.request.post(`${baseUrl}/fixture/refuse-save`, {
    data: { reviewId: await reviewIdOf(page), reason, count },
  })
  expect(response.status()).toBe(204)
}

async function refuseNextDelete(
  page: Page,
  reason: RefusalReason,
  count = 1
): Promise<void> {
  const response = await page.request.post(`${baseUrl}/fixture/refuse-delete`, {
    data: { reviewId: await reviewIdOf(page), reason, count },
  })
  expect(response.status()).toBe(204)
}

function trackWrites(page: Page): string[] {
  const writes: string[] = []
  page.on("request", (request) => {
    const method = request.method()
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return
    const path = new URL(request.url()).pathname
    if (path.startsWith("/api/")) writes.push(method + " " + path)
  })
  return writes
}

function cards(page: Page): Locator {
  return page.locator("[data-slot='card']")
}

function cardTitles(page: Page): Locator {
  return page.locator("[data-slot='card-title']")
}

function cardFor(page: Page, label: string): Locator {
  return cards(page).filter({ hasText: label })
}

function dialog(page: Page): Locator {
  return page.locator("[data-slot='dialog-content']")
}

/** The enlarged window while the discard question covers it: the question hides it from the role tree. */
function windowPane(page: Page): Locator {
  return page.locator("[data-slot='dialog-content']")
}

async function openEnlarged(page: Page, option: string): Promise<void> {
  await page.getByRole("button", { name: `${option} nagyítása` }).click()
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByRole("heading", { name: option })).toBeVisible()
}

function variantPicture(page: Page): Locator {
  return dialog(page).locator("[data-variant-picture]")
}

function overlayFrames(page: Page): Locator {
  return variantPicture(page).locator(
    "[class*='outline-mark-'], [data-mark-draft]"
  )
}

function drawToggle(page: Page): Locator {
  return page.getByRole("button", { name: "Jelölés rajzolása" })
}

function noteField(page: Page): Locator {
  return page.getByRole("textbox", { name: "Mit látsz itt?" })
}

function markList(page: Page): Locator {
  return dialog(page).getByRole("region", { name: "Jelölések" })
}

function discardQuestion(page: Page): Locator {
  return page.getByRole("alertdialog", {
    name: "Eldobod a félkész megjegyzést?",
  })
}

async function drawFrame(page: Page, fromX = 0.1, toX = 0.4): Promise<void> {
  const image = variantPicture(page).locator("img")
  await expect(image).toHaveCount(1)
  const box = await image.boundingBox()
  if (box === null) throw new Error("missing the B variant picture")
  await page.mouse.move(box.x + box.width * fromX, box.y + box.height * 0.3)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * toX, box.y + box.height * 0.7, {
    steps: suite.drawSteps,
  })
  await page.mouse.up()
}

async function drawHalfMark(
  page: Page,
  note = "A kártyák széle levágva."
): Promise<void> {
  await drawToggle(page).click()
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "true")
  await drawFrame(page)
  await expect(noteField(page)).toBeVisible()
  await noteField(page).fill(note)
}

async function draftRelativeBounds(page: Page): Promise<RelativeBounds> {
  const draft = await dialog(page).locator("[data-mark-draft]").boundingBox()
  const image = await variantPicture(page).locator("img").boundingBox()
  if (draft === null || image === null) {
    throw new Error("missing the draft frame or the picture")
  }
  return {
    x: (draft.x - image.x) / image.width,
    y: (draft.y - image.y) / image.height,
    width: draft.width / image.width,
    height: draft.height / image.height,
  }
}

function expectSameBounds(
  after: RelativeBounds,
  before: RelativeBounds
): void {
  expect(Math.abs(after.x - before.x)).toBeLessThan(suite.boundsTolerance)
  expect(Math.abs(after.y - before.y)).toBeLessThan(suite.boundsTolerance)
  expect(Math.abs(after.width - before.width)).toBeLessThan(suite.boundsTolerance)
  expect(Math.abs(after.height - before.height)).toBeLessThan(suite.boundsTolerance)
}

async function draftRect(page: Page): Promise<Rect> {
  const style = await dialog(page)
    .locator("[data-mark-draft]")
    .evaluate((element) => {
      if (!(element instanceof HTMLElement)) throw new Error("not an HTML element")
      return {
        left: element.style.left,
        top: element.style.top,
        width: element.style.width,
        height: element.style.height,
      }
    })
  function percent(value: string): number {
    if (!value.endsWith("%")) throw new Error("expected a percentage: " + value)
    return Number(value.slice(0, -1)) / 100
  }
  return {
    x: percent(style.left),
    y: percent(style.top),
    w: percent(style.width),
    h: percent(style.height),
  }
}

async function hasClass(locator: Locator, name: string): Promise<boolean> {
  return locator.evaluate(
    (element, className) => element.classList.contains(className),
    name
  )
}

const optionLabels = [
  "Nyilak a kártyasor két szélén",
  "Nyilak a cím sorában",
  "Pontok a sor alatt",
]

test("stands the Mostani állapot and exactly three cards with exactly one Javasolt badge, and choosing B selects b", async ({
  page,
}) => {
  await openGrid(page)
  await expect(cards(page)).toHaveCount(4)
  await expect(cardTitles(page)).toHaveText([
    "Mostani állapot",
    ...optionLabels,
  ])
  const recommended = cards(page)
    .locator("[data-slot='badge']")
    .filter({ hasText: /^Javasolt$/ })
  await expect(recommended).toHaveCount(1)
  await expect(recommended).toHaveText("Javasolt")
  await expect(
    cardFor(page, "Nyilak a cím sorában")
      .locator("[data-slot='badge']")
      .filter({ hasText: /^Javasolt$/ })
  ).toHaveCount(1)
  for (const label of optionLabels) {
    const choose = page.getByRole("button", { name: `${label}: Ezt választom` })
    await expect(choose).toBeVisible()
    await expect(choose).toBeEnabled()
  }
  await expect(cards(page).locator("img")).toHaveCount(4)
  // The agent mark of the B option is already on its card: one numbered frame.
  await expect(
    cardFor(page, "Nyilak a cím sorában")
      .locator("[data-slot='badge']")
      .filter({ hasText: /^1$/ })
  ).toHaveCount(1)

  const bChoose = page.getByRole("button", {
    name: "Nyilak a cím sorában: Ezt választom",
  })
  await bChoose.click()
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában: Kiválasztva" })
  ).toBeVisible()
  // The shared draft holds b: the decision panel's radio for B is the checked one.
  const bRadio = page.getByRole("radio", { name: /Nyilak a cím sorában/ })
  await expect(bRadio).toBeChecked()
  await expect(
    page.getByRole("radio", { name: /Nyilak a kártyasor két szélén/ })
  ).not.toBeChecked()

  await page.screenshot({ path: join(evidenceFolder, "variant-grid.png") })
})

test("enlarges B over the current state, the handle reveals both, and Jelölés rajzolása swaps the slider for the markable picture", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await expect(
    dialog(page).getByText("Válassz változatot az összehasonlításhoz.")
  ).toBeVisible()

  const slider = page.getByRole("slider", { name: "Képek összehasonlítása" })
  await expect(slider).toBeVisible()
  await expect(slider).toHaveAttribute("aria-valuenow", "50")
  const before = dialog(page).locator("[data-slot='compare-slider-before'] img")
  const after = dialog(page).locator("[data-slot='compare-slider-after'] img")
  await expect(before).toHaveAttribute("src", /picture-18\.svg$/)
  await expect(after).toHaveAttribute("src", /picture-20\.svg$/)
  await expect(dialog(page).getByText("Mostani állapot")).toBeVisible()
  // The drag needs the settled panes: the value is read from the position the pointer ends at.
  await rendered(page, () => page.evaluate(() => {
    const root = document.querySelector<HTMLElement>("[data-slot='compare-slider']")
    const images = root?.querySelectorAll("img")
    if (!images || images.length < 2) return false
    return Array.from(images).every((image) => image.complete)
  }), Boolean)

  const box = await slider.boundingBox()
  if (box === null) throw new Error("missing the compare slider")
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.5, {
    steps: suite.sliderSteps,
  })
  await page.mouse.up()
  const clip = await page.evaluate(() => {
    const root = document.querySelector<HTMLElement>("[data-slot='compare-slider']")
    const beforePane = root?.querySelector<HTMLElement>(
      "[data-slot='compare-slider-before']"
    )
    const afterPane = root?.querySelector<HTMLElement>(
      "[data-slot='compare-slider-after']"
    )
    if (!root || !beforePane || !afterPane) return null
    return {
      value: root.ariaValueNow,
      before: beforePane.style.clipPath,
      after: afterPane.style.clipPath,
    }
  })
  expect(clip).not.toBeNull()
  if (!clip || clip.value === null) throw new Error("missing the slider value")
  const value = Number(clip.value)
  expect(value).toBeGreaterThan(0)
  expect(value).toBeLessThan(suite.sliderLimitPercent)
  // The browser rounds the written insets, so each pane's revealed share is checked in percentage points.
  const beforeShare = Number(/([\d.]+)%/.exec(clip.before)?.[1])
  const afterShare = Number(/([\d.]+)%/.exec(clip.after)?.[1])
  expect(beforeShare).toBeGreaterThan(0)
  expect(beforeShare).toBeLessThan(100)
  expect(Math.abs(beforeShare - value)).toBeLessThan(suite.shareTolerancePoints)
  expect(Math.abs(afterShare - (100 - value))).toBeLessThan(suite.shareTolerancePoints)

  await page.screenshot({ path: join(evidenceFolder, "variant-compare.png") })

  await drawToggle(page).click()
  await expect(slider).toHaveCount(0)
  await expect(dialog(page).locator("img")).toHaveCount(1)
  const standalone = variantPicture(page).locator("img")
  await expect(standalone).toHaveAttribute("src", /picture-18\.svg$/)
  expect(await rendered(standalone, () =>
      standalone.evaluate(
        (image) =>
          image instanceof HTMLImageElement &&
          image.complete &&
          image.naturalWidth > 0
      ), matches(true)))
    .toBe(true)
  await expect(
    dialog(page).getByRole("button", { name: "1. jelölés, Nyilak a cím sorában" })
  ).toBeVisible()
})

test("keeps the place of the enlarged picture and takes a mark on it while its file is still loading", async ({
  page,
}) => {
  const release = Promise.withResolvers<undefined>()
  await page.route("**/picture-18.svg", async (route) => {
    await release.promise
    await route.continue()
  })
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawToggle(page).click()
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "true")
  const image = variantPicture(page).locator("img")
  await expect(image).toHaveJSProperty("complete", false)
  const loading = await variantPicture(page).boundingBox()
  expect(loading?.height).toBeGreaterThan(0)
  await drawFrame(page)
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()
  await expect(noteField(page)).toBeVisible()
  await expect(image).toHaveJSProperty("complete", false)

  release.resolve(undefined)
  await expect(image).toHaveJSProperty("complete", true)
  await expect(image).not.toHaveJSProperty("naturalWidth", 0)
  const loaded = await variantPicture(page).boundingBox()
  expect(loaded?.height).toBe(loading?.height)
})

test("keeps the window open on an outside press without a frame, and locks the switch, Bezárás, Ezt választom and the outside press on a half-done mark", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawToggle(page).click()
  await page.mouse.click(8, 8)
  await expect(dialog(page)).toBeVisible()
  await expect(discardQuestion(page)).toHaveCount(0)

  await drawFrame(page)
  await noteField(page).fill("A kártyák széle levágva.")
  await page.screenshot({ path: join(evidenceFolder, "variant-mark-draft.png") })

  const switchGroup = page.getByRole("group", { name: "Változatok" })
  for (const label of optionLabels) {
    await expect(switchGroup.getByRole("button", { name: label })).toBeDisabled()
  }
  const otherOption = switchGroup.getByRole("button", {
    name: "Nyilak a kártyasor két szélén",
  })
  await otherOption.click({ force: true })
  await expect(
    dialog(page).getByRole("heading", { name: "Nyilak a cím sorában" })
  ).toBeVisible()

  const beforeStay = await draftRelativeBounds(page)
  const beforeRect = await draftRect(page)
  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(discardQuestion(page)).toBeVisible()
  await expect(windowPane(page)).toBeVisible()
  await discardQuestion(page).getByRole("button", { name: "Maradok" }).click()
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(dialog(page)).toBeVisible()
  // Maradok kept the drawn frame and the typed note.
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()
  await expect(noteField(page)).toHaveValue("A kártyák széle levágva.")
  expectSameBounds(await draftRelativeBounds(page), beforeStay)
  expect(await draftRect(page)).toEqual(beforeRect)

  await dialog(page).getByRole("button", { name: "Ezt választom" }).click()
  await expect(discardQuestion(page)).toBeVisible()
  await expect(windowPane(page)).toBeVisible()
  await discardQuestion(page).getByRole("button", { name: "Maradok" }).click()
  await expect(discardQuestion(page)).toHaveCount(0)
  expectSameBounds(await draftRelativeBounds(page), beforeStay)
  expect(await draftRect(page)).toEqual(beforeRect)

  await page.mouse.click(8, 8)
  await expect(discardQuestion(page)).toBeVisible()
  await expect(windowPane(page)).toBeVisible()
})

test("turns marking off on the first Escape and closes the window on the second", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawToggle(page).click()
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "true")

  await page.keyboard.press("Escape")
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")
  await expect(drawToggle(page)).toBeFocused()
  await expect(dialog(page)).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában nagyítása" })
  ).toBeFocused()
})

test("exits marking from the focused draft textarea on Escape, focuses the toggle and closes the window on the second Escape", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawHalfMark(page)
  const note = noteField(page)
  await expect(note).toBeFocused()
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(note).toHaveCount(0)
  await expect(dialog(page).locator("[data-mark-draft]")).toHaveCount(0)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")
  await expect(drawToggle(page)).toBeFocused()
  await expect(dialog(page)).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában nagyítása" })
  ).toBeFocused()
})

test("closes only the discard question on Escape and keeps the draft frame and note", async ({
  page,
}) => {
  await openGrid(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawHalfMark(page)
  const beforeEscape = await draftRelativeBounds(page)
  const beforeRect = await draftRect(page)

  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(discardQuestion(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(dialog(page)).toBeVisible()
  await expect(windowPane(page)).toBeVisible()
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()
  await expect(noteField(page)).toHaveValue("A kártyák széle levágva.")
  expectSameBounds(await draftRelativeBounds(page), beforeEscape)
  expect(await draftRect(page)).toEqual(beforeRect)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "true")
  const switchGroup = page.getByRole("group", { name: "Változatok" })
  for (const label of optionLabels) {
    await expect(switchGroup.getByRole("button", { name: label })).toBeDisabled()
  }
})

test("saves the B mark to the B picture alone and leaves the other variants untouched", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const reviewId = await reviewIdOf(page)
  const before = await storedState(page)
  expect(before.markers).toHaveLength(1)
  const agentBefore = before.markers.find((mark) => mark.author === "agent")
  if (agentBefore === undefined) throw new Error("missing the agent mark")

  await openEnlarged(page, "Nyilak a cím sorában")
  await drawHalfMark(page)
  const drawn = await draftRect(page)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(noteField(page)).toHaveCount(0)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")
  const saved = markList(page).getByRole("listitem").filter({
    hasText: "A kártyák széle levágva.",
  })
  await expect(saved).toHaveCount(1)

  const after = await storedState(page)
  expect(after.markers).toHaveLength(2)
  expect(after.markers.find((mark) => mark.id === agentBefore.id)).toEqual(
    agentBefore
  )
  expect(after.markers.filter((mark) => mark.optionId === "a")).toEqual(
    before.markers.filter((mark) => mark.optionId === "a")
  )
  expect(after.markers.filter((mark) => mark.optionId === "c")).toEqual(
    before.markers.filter((mark) => mark.optionId === "c")
  )
  const own = after.markers.find((mark) => mark.author === "user")
  if (own === undefined) throw new Error("missing the saved mark")
  expect(own.optionId).toBe("b")
  expect(own.note).toBe("A kártyák széle levágva.")
  expect(own.color).toBe("blue")
  expect(own.shape).toBe("rect")
  expect(own.n).toBe(2)
  expect(own.x).toBeCloseTo(drawn.x, suite.markDigits)
  expect(own.y).toBeCloseTo(drawn.y, suite.markDigits)
  expect(own.w).toBeCloseTo(drawn.w, suite.markDigits)
  expect(own.h).toBeCloseTo(drawn.h, suite.markDigits)

  // Marking again shows the saved frame on the B picture beside the agent frame.
  await drawToggle(page).click()
  await expect(
    dialog(page).getByRole("button", { name: "1. jelölés, Nyilak a cím sorában" })
  ).toBeVisible()
  await expect(
    dialog(page).getByRole("button", { name: "2. jelölés, Nyilak a cím sorában" })
  ).toBeVisible()
  await drawToggle(page).click()

  // Another variant shows its own picture with no mark of B.
  await page
    .getByRole("group", { name: "Változatok" })
    .getByRole("button", { name: "Nyilak a kártyasor két szélén" })
    .click()
  await expect(
    dialog(page).getByRole("heading", { name: "Nyilak a kártyasor két szélén" })
  ).toBeVisible()
  await expect(
    dialog(page).locator("[data-slot='compare-slider-before'] img")
  ).toHaveAttribute("src", /picture-17\.svg$/)
  await expect(
    markList(page).getByText("Ehhez a változathoz nincs jelölés")
  ).toBeVisible()
  await expect(
    markList(page).getByRole("listitem").filter({
      hasText: "A kártyák széle levágva.",
    })
  ).toHaveCount(0)

  // The agent mark stayed on B, and the saved mark shows on the B card alone.
  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  const bCard = cardFor(page, "Nyilak a cím sorában")
  const aCard = cardFor(page, "Nyilak a kártyasor két szélén")
  const cCard = cardFor(page, "Pontok a sor alatt")
  // The frames on the card are numbered: the saved mark shows on the B card alone.
  await expect(
    bCard.locator("[data-slot='badge']").filter({ hasText: /^2$/ })
  ).toHaveCount(1)
  await expect(
    bCard.locator("[data-slot='badge']").filter({ hasText: /^1$/ })
  ).toHaveCount(1)
  await expect(aCard.locator("[data-slot='badge']")).toHaveCount(0)
  await expect(cCard.locator("[data-slot='badge']")).toHaveCount(0)
  await expect(aCard.locator("img")).toHaveAttribute("src", /picture-17\.svg$/)
  await expect(cCard.locator("img")).toHaveAttribute("src", /picture-19\.svg$/)

  // The saved marker survives a reload because it lives in the server store.
  await page.reload()
  await page.waitForSelector(
    '[data-testid="variants-fixture"][data-ready="true"]'
  )
  expect(await reviewIdOf(page)).toBe(reviewId)
  await expect(aCard.locator("[data-slot='badge']")).toHaveCount(0)
  await openEnlarged(page, "Nyilak a cím sorában")
  await expect(
    markList(page)
      .getByRole("listitem")
      .filter({ hasText: "A kártyák széle levágva." })
  ).toBeVisible()
  await drawToggle(page).click()
  await expect(
    dialog(page).getByRole("button", { name: "2. jelölés, Nyilak a cím sorában" })
  ).toHaveCount(1)
  expect((await storedState(page)).markers).toEqual(after.markers)
})

test("edits and deletes the saved B marker through the mark handlers and updates both the list and the card", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawHalfMark(page)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(noteField(page)).toHaveCount(0)

  const saved = await storedState(page)
  const own = saved.markers.find((mark) => mark.author === "user")
  if (own === undefined) throw new Error("missing the saved mark")
  const markerNumber = own.n
  const ownRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: "A kártyák széle levágva." })
  await expect(ownRow).toHaveCount(1)

  await ownRow
    .getByRole("button", {
      name: `${String(markerNumber)}. jelölés szerkesztése`,
    })
    .click()
  const editor = page.getByRole("textbox", {
    name: `A ${String(markerNumber)}. jelölés szövege`,
  })
  await expect(editor).toBeVisible()
  await expect(editor).toHaveValue("A kártyák széle levágva.")
  const newNote = "A kártyák széle és a címe levágva."
  await editor.fill(newNote)
  await page.getByRole("button", { name: "Zöld", exact: true }).click()
  await page.getByRole("button", { name: "Kör", exact: true }).click()
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(editor).toHaveCount(0)
  const editedRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: newNote })
  await expect(editedRow).toHaveCount(1)

  const afterEdit = await storedState(page)
  expect(afterEdit.markers).toHaveLength(2)
  const edited = afterEdit.markers.find((mark) => mark.id === own.id)
  if (edited === undefined) throw new Error("missing the edited mark")
  expect(edited.note).toBe(newNote)
  expect(edited.color).toBe("green")
  expect(edited.shape).toBe("ellipse")
  expect(edited.optionId).toBe("b")
  expect(edited.x).toBe(own.x)
  expect(edited.y).toBe(own.y)
  expect(edited.w).toBe(own.w)
  expect(edited.h).toBe(own.h)

  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  const bCard = cardFor(page, "Nyilak a cím sorában")
  const cardFrame = bCard
    .locator("[class*='outline-mark-']")
    .filter({ hasText: /^2$/ })
  await expect(cardFrame).toHaveCount(1)
  expect(await hasClass(cardFrame, "outline-mark-green")).toBe(true)
  expect(await hasClass(cardFrame, "rounded-[50%]")).toBe(true)

  await page.getByRole("button", { name: "Nyilak a cím sorában nagyítása" }).click()
  await expect(dialog(page)).toBeVisible()
  const rowAfterReopen = markList(page)
    .getByRole("listitem")
    .filter({ hasText: newNote })
  await expect(rowAfterReopen).toHaveCount(1)
  await rowAfterReopen
    .getByRole("button", {
      name: `${String(markerNumber)}. jelölés törlése`,
    })
    .click()
  await expect(rowAfterReopen).toHaveCount(0)
  await expect(markList(page).getByRole("listitem")).toHaveCount(1)

  const afterDelete = await storedState(page)
  expect(afterDelete.markers).toHaveLength(1)
  expect(afterDelete.markers[0]?.author).toBe("agent")
  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    bCard.locator("[data-slot='badge']").filter({ hasText: /^2$/ })
  ).toHaveCount(0)
  await expect(
    bCard.locator("[data-slot='badge']").filter({ hasText: /^1$/ })
  ).toHaveCount(1)
  await expect(
    bCard.locator("[class*='outline-mark-']").filter({ hasText: /^2$/ })
  ).toHaveCount(0)
})

test("closes on Ezt választom with the shared draft on b, the badge and radio selected, and zero server writes; the slider keeps the saved note in the list with no frame over the pictures", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const before = await storedState(page)
  await openEnlarged(page, "Nyilak a cím sorában")

  await expect(
    markList(page)
      .getByRole("listitem")
      .filter({ hasText: "Nézd meg a két lapozónyilat a cím sorában." })
  ).toBeVisible()
  await expect(overlayFrames(page)).toHaveCount(0)
  await expect(dialog(page).locator("[data-mark-draft]")).toHaveCount(0)
  const slider = page.getByRole("slider", { name: "Képek összehasonlítása" })
  await expect(slider).toBeVisible()
  const writes = trackWrites(page)
  expect(writes).toEqual([])

  await dialog(page).getByRole("button", { name: "Ezt választom" }).click()
  await expect(dialog(page)).toHaveCount(0)
  expect(writes).toEqual([])
  expect(await storedState(page)).toEqual(before)

  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában: Kiválasztva" })
  ).toBeVisible()
  await expect(page.getByRole("radio", { name: /Nyilak a cím sorában/ })).toBeChecked()
})

test("shows a red toast with the translated reason, keeps the draft open and retries the save", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const before = await storedState(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  const reason = "status"
  await refuseNextSave(page, reason, 1)
  await drawHalfMark(page)
  const drawn = await draftRect(page)

  const [refusal] = await Promise.all([
    page.waitForResponse("**" + reviewsRoutes.saveMark.replace(":reviewId", "*")),
    page.getByRole("button", { name: "Mentés", exact: true }).click(),
  ])
  expect(refusal.status()).toBe(409)
  expect(await refusal.json()).toStrictEqual({ _tag: "Refused", reason })
  const toast = page
    .locator("[data-slot='toast']")
    .filter({ hasText: "A jelölés mentése nem sikerült" })
  await expect(toast).toBeVisible()
  await expect(toast.locator("[data-slot='toast-description']")).toHaveText(
    "A tétel jelenlegi állapotában ez a művelet nem végezhető el."
  )
  await expect(toast.locator("[data-slot='toast-icon'] svg")).toHaveClass(
    /text-destructive/
  )
  await expect(dialog(page)).toBeVisible()
  await expect(noteField(page)).toBeVisible()
  await expect(noteField(page)).toHaveValue("A kártyák széle levágva.")
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "true")
  expect(await draftRect(page)).toEqual(drawn)
  expect(await storedState(page)).toEqual(before)
  await expect(
    markList(page)
      .getByRole("listitem")
      .filter({ hasText: "A kártyák széle levágva." })
  ).toHaveCount(0)

  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(noteField(page)).toHaveCount(0)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")
  await expect(
    markList(page)
      .getByRole("listitem")
      .filter({ hasText: "A kártyák széle levágva." })
  ).toHaveCount(1)
  const after = await storedState(page)
  expect(after.markers).toHaveLength(2)
  const own = after.markers.find((mark) => mark.author === "user")
  expect(own?.optionId).toBe("b")
  expect(own?.note).toBe("A kártyák széle levágva.")
})

test("locks the note field, the shape and colour pickers and Mentés while the save answer is on the way and frees them after it", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const reviewId = await reviewIdOf(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  await refuseNextSave(page, "status", 1)
  await drawHalfMark(page)

  const markersUrl = baseUrl + reviewsRoutes.saveMark.replace(":reviewId", encodeURIComponent(reviewId))
  const submittedBounds = await draftRelativeBounds(page)
  const save = page.getByRole("button", { name: "Mentés", exact: true })
  const shapeButtons = dialog(page)
    .getByRole("group", { name: "A jelölés alakja" })
    .getByRole("button")
  const colorButtons = dialog(page)
    .getByRole("group", { name: "A jelölés színe" })
    .getByRole("button")
  await expect(save).toBeEnabled()
  await withHeldResponse(page, markersUrl, "POST", async (received) => {
    const [response] = await Promise.all([received, save.click()])
    expect(response.status()).toBe(409)
    expect(await response.json()).toStrictEqual({ _tag: "Refused", reason: "status" })

    await expect(noteField(page)).toBeDisabled()
    await expect(save).toBeDisabled()
    for (const group of [shapeButtons, colorButtons]) {
      expect(await group.count()).toBeGreaterThan(1)
      for (const picker of await group.all()) await expect(picker).toBeDisabled()
    }
    await drawFrame(page, 0.5, 0.8)
    expectSameBounds(await draftRelativeBounds(page), submittedBounds)
  })

  const toast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(toast).toBeVisible()
  await expect(toast.locator('[data-slot="toast-description"]')).toHaveText("A tétel jelenlegi állapotában ez a művelet nem végezhető el.")
  await expect(noteField(page)).toBeEnabled()
  await expect(noteField(page)).toHaveValue("A kártyák széle levágva.")
  await expect(save).toBeEnabled()
  for (const group of [shapeButtons, colorButtons]) {
    for (const picker of await group.all()) await expect(picker).toBeEnabled()
  }
  expectSameBounds(await draftRelativeBounds(page), submittedBounds)

  await drawFrame(page, 0.5, 0.8)
  const redrawn = await draftRelativeBounds(page)
  expect(Math.abs(redrawn.x - submittedBounds.x)).toBeGreaterThan(suite.minRedrawShift)

  await save.click()
  await expect(noteField(page)).toHaveCount(0)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")

  await drawHalfMark(page, "A második jelölés.")
  await expect(noteField(page)).toBeEnabled()
  await expect(save).toBeEnabled()
  for (const group of [shapeButtons, colorButtons]) {
    for (const picker of await group.all()) await expect(picker).toBeEnabled()
  }
})

test("discards the half-done mark on Eldobom after Bezárás, saves nothing and returns the focus to the original Nagyítás button", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const before = await storedState(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  const writes = trackWrites(page)
  await drawHalfMark(page)
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()

  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(discardQuestion(page)).toBeVisible()
  await discardQuestion(page).getByRole("button", { name: "Eldobom" }).click()
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában nagyítása" })
  ).toBeFocused()
  expect(writes).toEqual([])
  expect(await storedState(page)).toEqual(before)

  // The half-done mark was not saved: the B list still holds the agent mark alone.
  await openEnlarged(page, "Nyilak a cím sorában")
  await expect(markList(page).getByRole("listitem")).toHaveCount(1)
  await expect(
    markList(page).getByRole("listitem").filter({
      hasText: "A kártyák széle levágva.",
    })
  ).toHaveCount(0)
  await expect(dialog(page).locator("[data-mark-draft]")).toHaveCount(0)
})

test("discards the half-done mark on Eldobom after Ezt választom, chooses B and returns the focus to the original Nagyítás button", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const before = await storedState(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  const writes = trackWrites(page)
  await drawHalfMark(page)

  await dialog(page).getByRole("button", { name: "Ezt választom" }).click()
  await expect(discardQuestion(page)).toBeVisible()
  await discardQuestion(page).getByRole("button", { name: "Eldobom" }).click()
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában: Kiválasztva" })
  ).toBeVisible()
  await expect(page.getByRole("radio", { name: /Nyilak a cím sorában/ })).toBeChecked()
  await expect(
    page.getByRole("radio", { name: /Nyilak a kártyasor két szélén/ })
  ).not.toBeChecked()
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában nagyítása" })
  ).toBeFocused()
  expect(writes).toEqual([])
  expect(await storedState(page)).toEqual(before)
})

test("discards the half-done mark on Eldobom after an outside press, closes the window and returns the focus to the original Nagyítás button", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const before = await storedState(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  const writes = trackWrites(page)
  await drawHalfMark(page)

  await page.mouse.click(8, 8)
  await expect(discardQuestion(page)).toBeVisible()
  await discardQuestion(page).getByRole("button", { name: "Eldobom" }).click()
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Nyilak a cím sorában nagyítása" })
  ).toBeFocused()
  expect(writes).toEqual([])
  expect(await storedState(page)).toEqual(before)
})

test("closes the window over a half-done comment without a question and keeps the exact text", async ({
  page,
}) => {
  await openGrid(page)
  await page.getByRole("tab", { name: /Megjegyzések/ }).click()
  const comment = page.getByRole("textbox", {
    name: "Új megjegyzés az egész tételhez",
  })
  const typed = "Ez a hozzászólás félig kész."
  await comment.fill(typed)

  await openEnlarged(page, "Nyilak a cím sorában")
  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(comment).toHaveValue(typed)
})

test("closes the window over a half-done decision note without a question and keeps the exact text", async ({
  page,
}) => {
  await openGrid(page)
  const note = page.getByRole("textbox", {
    name: "Megjegyzés vagy kért változtatás",
  })
  const typed = "Ez a döntési megjegyzés félig kész."
  await note.fill(typed)

  await openEnlarged(page, "Nyilak a cím sorában")
  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(discardQuestion(page)).toHaveCount(0)
  await expect(note).toHaveValue(typed)
})

test("saves nothing on Mégse and returns the focus to the Jelölés rajzolása button", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const before = await storedState(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  const writes = trackWrites(page)
  await drawHalfMark(page)
  await expect(dialog(page).locator("[data-mark-draft]")).toBeVisible()

  await page.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(noteField(page)).toHaveCount(0)
  await expect(dialog(page).locator("[data-mark-draft]")).toHaveCount(0)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")
  await expect(drawToggle(page)).toBeFocused()
  await expect(
    markList(page).getByRole("listitem").filter({
      hasText: "A kártyák széle levágva.",
    })
  ).toHaveCount(0)
  expect(writes).toEqual([])
  expect(await storedState(page)).toEqual(before)
})

test("takes a new mark from a refreshed review into the list and card while keeping the mark saved here once", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const reviewId = await reviewIdOf(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  const savedNote = "A kártyák széle levágva."
  await drawHalfMark(page, savedNote)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(noteField(page)).toHaveCount(0)
  const savedRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: savedNote })
  await expect(savedRow).toHaveCount(1)

  const addedNote = "Az új lapozónyíl a cím sorában áll."
  const addedRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: addedNote })
  const response = await page.request.post(
    baseUrl + reviewsRoutes.saveMark.replace(":reviewId", encodeURIComponent(reviewId)),
    {
      data: {
        kind: "variants",
        author: "user",
        optionId: "b",
        x: 0.1,
        y: 0.2,
        w: 0.2,
        h: 0.2,
        color: "green",
        shape: "rect",
        note: addedNote,
      },
    }
  )
  expect(response.ok()).toBe(true)

  await expect(addedRow).toHaveCount(0)
  await refreshReview(page, 2)

  await expect(addedRow).toHaveCount(1)
  await expect(savedRow).toHaveCount(1)
  await expect(markList(page).getByRole("listitem")).toHaveCount(3)
  expect(await reviewIdOf(page)).toBe(reviewId)

  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  const bCard = cardFor(page, "Nyilak a cím sorában")
  await expect(
    bCard.locator("[data-slot='badge']").filter({ hasText: /^3$/ })
  ).toHaveCount(1)
  await expect(
    bCard.locator("[data-slot='badge']").filter({ hasText: /^2$/ })
  ).toHaveCount(1)
})

test("keeps one row and one frame when a refreshed review delivers the saved mark before its save response arrives", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  const reviewId = await reviewIdOf(page)
  await openEnlarged(page, "Nyilak a cím sorában")
  const savedNote = "A kártyák széle levágva."
  await drawHalfMark(page, savedNote)

  const markersUrl = baseUrl + reviewsRoutes.saveMark.replace(":reviewId", encodeURIComponent(reviewId))
  const savedRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: savedNote })
  await withHeldResponse(page, markersUrl, "POST", async (received) => {
    const [response] = await Promise.all([
      received,
      page.getByRole("button", { name: "Mentés", exact: true }).click(),
    ])
    expect(response.ok()).toBe(true)
    await expect(savedRow).toHaveCount(0)
    await refreshReview(page, 2)
    await expect(savedRow).toHaveCount(1)
  })

  await expect(noteField(page)).toHaveCount(0)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")

  await expect(savedRow).toHaveCount(1)
  await expect(markList(page).getByRole("listitem")).toHaveCount(2)

  await drawToggle(page).click()
  await expect(
    dialog(page).getByRole("button", { name: "2. jelölés, Nyilak a cím sorában" })
  ).toHaveCount(1)
  await drawToggle(page).click()

  await dialog(page).getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog(page)).toHaveCount(0)
  const bCard = cardFor(page, "Nyilak a cím sorában")
  await expect(
    bCard.locator("[class*='outline-mark-']").filter({ hasText: /^2$/ })
  ).toHaveCount(1)
  await expect(
    bCard.locator("[data-slot='badge']").filter({ hasText: /^2$/ })
  ).toHaveCount(1)
})

test("keeps a deleted variant mark gone when its late save answer arrives", async ({
  page,
}) => {
  const label = "Nyilak a cím sorában"
  const note = "A válasz előtt törölt jelölés."
  await openGrid(page, { server: true })
  await openEnlarged(page, label)
  await drawHalfMark(page, note)
  const reviewId = encodeURIComponent(await reviewIdOf(page))
  const markersUrl = baseUrl + reviewsRoutes.saveMark.replace(":reviewId", reviewId)
  const row = markList(page).getByRole("listitem").filter({ hasText: note })
  const frame = await withHeldResponse(page, markersUrl, "POST", async (received) => {
    const [response] = await Promise.all([
      received,
      page.getByRole("button", { name: "Mentés", exact: true }).click(),
    ])
    expect(response.ok()).toBe(true)

    const stored = (await storedState(page)).markers.find((mark) => mark.note === note)
    if (stored === undefined) throw new Error("missing the saved mark")

    const frame = dialog(page).getByRole("button", {
      name: `${String(stored.n)}. jelölés, ${label}`,
    })
    await expect(row).toHaveCount(0)
    await expect(frame).toHaveCount(0)
    await refreshReview(page, 2)
    await expect(row).toHaveCount(1)
    await expect(frame).toHaveCount(1)

    // Deleting through the API makes the refresh responsible for removing the mark from this view.
    const deletion = await page.request.delete(
      baseUrl + reviewsRoutes.marker.replace(":reviewId", reviewId).replace(":markerId", encodeURIComponent(stored.id)),
      { headers: { "content-type": "application/json" } }
    )
    expect(deletion.ok()).toBe(true)
    await refreshReview(page, 3)
    await expect(row).toHaveCount(0)
    await expect(frame).toHaveCount(0)
    await expect(noteField(page)).toBeDisabled()
    return frame
  })

  await expect(noteField(page)).toHaveCount(0)
  await drawToggle(page).click()
  await expect(variantPicture(page).locator("img")).toHaveCount(1)
  expect({ rows: await row.count(), frames: await frame.count() }).toEqual({
    rows: 0,
    frames: 0,
  })
})

test("retains a saved variant mark through a pre-save refresh until a refresh carries it", async ({
  page,
}) => {
  const label = "Nyilak a cím sorában"
  const note = "A frissítés olvasása után mentett jelölés."
  await openGrid(page, { server: true })
  await openEnlarged(page, label)
  await drawHalfMark(page, note)
  const fixture = page.getByTestId("variants-fixture")
  const reviewId = encodeURIComponent(await reviewIdOf(page))
  const stateUrl = `${baseUrl}/fixture/state/${reviewId}`
  const markersUrl = baseUrl + reviewsRoutes.saveMark.replace(":reviewId", reviewId)
  // Only a refresh should make this independent mark appear or disappear in the list.
  const staleOnlyNote = "Csak a mentés előtti frissítésben látható jelölés."
  const staleOnly = await page.request.post(markersUrl, {
    data: {
      kind: "variants",
      author: "user",
      optionId: "b",
      x: 0.6,
      y: 0.2,
      w: 0.2,
      h: 0.2,
      note: staleOnlyNote,
    },
  })
  expect(staleOnly.ok()).toBe(true)
  const staleOnlyMarker = parseMarker(await staleOnly.json())
  const before = await storedState(page)
  const row = markList(page).getByRole("listitem").filter({ hasText: note })
  const staleOnlyRow = markList(page).getByRole("listitem").filter({ hasText: staleOnlyNote })
  await withHeldResponse(page, stateUrl, "GET", async (received) => {
    const [stale] = await Promise.all([received, requestRefresh(page)])
    expect(stale.ok()).toBe(true)
    const snapshot = parseState(await stale.json())
    expect(snapshot).toEqual(before)
    expect(snapshot.markers.some((mark) => mark.note === note)).toBe(false)
    await expect(fixture).toHaveAttribute("data-snapshot-count", "1")

    const [save] = await Promise.all([
      page.waitForResponse((response) =>
        response.url() === markersUrl && response.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Mentés", exact: true }).click(),
    ])
    expect(save.ok()).toBe(true)
    await expect(noteField(page)).toHaveCount(0)
    await expect(row).toHaveCount(1)
    await expect(staleOnlyRow).toHaveCount(0)
  })
  await expect(fixture).toHaveAttribute("data-snapshot-count", "2")
  await expect(staleOnlyRow).toHaveCount(1)
  await expect(row).toHaveCount(1)

  const removeStaleOnly = await page.request.delete(
    baseUrl + reviewsRoutes.marker.replace(":reviewId", reviewId).replace(":markerId", encodeURIComponent(staleOnlyMarker.id)),
    { headers: { "content-type": "application/json" } }
  )
  expect(removeStaleOnly.ok()).toBe(true)
  const [fresh] = await Promise.all([
    page.waitForResponse((response) =>
      response.url() === stateUrl && response.request().method() === "GET"
    ),
    refreshReview(page, 3),
  ])
  expect(fresh.ok()).toBe(true)
  expect(parseState(await fresh.json()).markers.filter((mark) => mark.note === note)).toHaveLength(1)
  await expect(staleOnlyRow).toHaveCount(0)
  await expect(row).toHaveCount(1)
  const saved = (await storedState(page)).markers.find((marker) => marker.note === note)
  if (saved === undefined) throw new Error("missing the saved mark")
  const deletion = await page.request.delete(
    baseUrl + reviewsRoutes.marker.replace(":reviewId", reviewId).replace(":markerId", encodeURIComponent(saved.id)),
    { headers: { "content-type": "application/json" } }
  )
  expect(deletion.ok()).toBe(true)
  await refreshReview(page, 4)
  await expect(row).toHaveCount(0)
})

test("names a refused delete as a failed delete, shows the translated reason and keeps the mark", async ({
  page,
}) => {
  await openGrid(page, { server: true })
  await openEnlarged(page, "Nyilak a cím sorában")
  await drawHalfMark(page)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(noteField(page)).toHaveCount(0)
  const saved = await storedState(page)
  const own = saved.markers.find((mark) => mark.author === "user")
  if (own === undefined) throw new Error("missing the saved mark")
  const row = markList(page)
    .getByRole("listitem")
    .filter({ hasText: "A kártyák széle levágva." })
  await expect(row).toHaveCount(1)
  const reason = "author"
  await refuseNextDelete(page, reason, 1)

  const marker = reviewsRoutes.marker.replace(":reviewId", "*").replace(":markerId", encodeURIComponent(own.id))
  const refused = page.waitForResponse("**" + marker)
  await row
    .getByRole("button", {
      name: `${String(own.n)}. jelölés törlése`,
    })
    .click()
  const refusal = await refused
  expect(refusal.status()).toBe(409)
  expect(await refusal.json()).toStrictEqual({ _tag: "Refused", reason })
  const toast = page
    .locator("[data-slot='toast']")
    .filter({ hasText: "A jelölés törlése nem sikerült" })
  await expect(toast).toBeVisible()
  await expect(toast.locator("[data-slot='toast-title']")).toHaveText(
    "A jelölés törlése nem sikerült"
  )
  await expect(toast.locator("[data-slot='toast-description']")).toHaveText(
    "Ezt a jelölést nem módosíthatod."
  )
  await expect(toast.locator("[data-slot='toast-icon'] svg")).toHaveClass(
    /text-destructive/
  )
  await expect(row).toHaveCount(1)
  expect(await storedState(page)).toEqual(saved)
})

test("removes the temporary fixture folder and its child service when startup fails", async () => {
  const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url))
  const serveFile = fileURLToPath(new URL("./serve.ts", import.meta.url))
  const before = new Set(await readdir(tmpdir()))
  const child = spawn("bun", [serveFile], {
    cwd: repoRoot,
    env: { ...process.env, IMAGE_VARIANTS_FIXTURE_FAIL: "after-marks" },
    stdio: ["ignore", "pipe", "ignore"],
  })
  let output = ""
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.stdout.setEncoding("utf8")
    child.stdout.on("data", (chunk: string) => {
      output += chunk
      if (output.includes("\n")) {
        child.kill("SIGTERM")
        reject(new Error("the fixture startup did not fail: " + output))
      }
    })
    child.once("error", reject)
    child.once("exit", (code) => {
      resolve(code)
    })
  })
  expect(exitCode).not.toBe(0)
  const after = await readdir(tmpdir())
  const leftovers = after.filter(
    (name) => name.startsWith("image-variants-fixture-") && !before.has(name)
  )
  expect(leftovers).toEqual([])
})
