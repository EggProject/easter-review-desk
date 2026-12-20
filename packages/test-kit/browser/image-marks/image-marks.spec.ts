import { eventsRoutes } from "@easter-review-desk-mcp/contract/http/events/group"
import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { config as shared } from "../../src/config.ts"
import { evidencePath, suite } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"

const evidenceFolder = evidencePath(suite.evidence)

interface ServeLine {
  readonly url: string
}

interface StoredMark {
  readonly id: string
  readonly n: number
  readonly author: string
  readonly note: string
  readonly color?: string
  readonly shape?: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

interface StoredState {
  readonly markers: ReadonlyArray<StoredMark>
}

let service: StartedService | undefined
let baseUrl = ""

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  return typeof Object.entries(value).find(([key]) => key === "url")?.[1] === "string"
}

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

function readOptionalString(value: unknown, name: string): string | undefined {
  const field = readOptionalField(value, name)
  if (field === undefined) return undefined
  if (typeof field !== "string") throw new Error("field is not a string: " + name)
  return field
}

function readNumber(value: unknown, name: string): number {
  const field = readField(value, name)
  if (typeof field !== "number") throw new Error("field is not a number: " + name)
  return field
}

function parseMark(raw: unknown): StoredMark {
  const color = readOptionalString(raw, "color")
  const shape = readOptionalString(raw, "shape")
  return {
    id: readString(raw, "id"),
    n: readNumber(raw, "n"),
    author: readString(raw, "author"),
    note: readString(raw, "note"),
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
  return { markers: markers.map(parseMark) }
}

test.beforeAll(async () => {
  service = await startService(
    "packages/test-kit/browser/image-marks/serve.ts"
  )
  if (!isServeLine(service.line)) {
    throw new Error("unexpected serve line: " + JSON.stringify(service.line))
  }
  baseUrl = service.line.url
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service?.stop()
})

async function openFixture(page: Page): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: shared.rendering.colorScheme })
  const events = page.waitForResponse(baseUrl + eventsRoutes.stream)
  await page.goto(baseUrl)
  expect((await events).status()).toBe(204)
  await page.waitForSelector(
    '[data-testid="image-marks-fixture"][data-ready="true"]'
  )
}

async function reviewIdOf(page: Page): Promise<string> {
  const id = await page
    .getByTestId("image-marks-fixture")
    .getAttribute("data-review-id")
  if (id === null || id === "") throw new Error("missing review id")
  return id
}

async function storedState(page: Page): Promise<StoredState> {
  const response = await page.request.get(
    baseUrl + "/fixture/state/" + encodeURIComponent(await reviewIdOf(page))
  )
  expect(response.status()).toBe(200)
  const value: unknown = await response.json()
  return parseState(value)
}

async function imageBox(page: Page): Promise<{
  x: number
  y: number
  width: number
  height: number
}> {
  const box = await page.getByTestId("mark-image").boundingBox()
  if (box === null) throw new Error("missing image box")
  return box
}

function frameOf(page: Page, n: number): Locator {
  return page.getByRole("button", {
    name: String(n) + ". jelölés, Utána",
    exact: true,
  })
}

function listOf(page: Page): Locator {
  return page.getByRole("region", { name: "Jelölések" })
}

function noteField(page: Page): Locator {
  return page.getByRole("textbox", { name: "Mit látsz itt?" })
}

function drawToggle(page: Page): Locator {
  return page.getByRole("button", { name: "Jelölés rajzolása" })
}

function saveButton(page: Page): Locator {
  return page.getByRole("button", { name: "Mentés", exact: true })
}

function cancelButton(page: Page): Locator {
  return page.getByRole("button", { name: "Mégse", exact: true })
}

async function openDrawing(page: Page): Promise<void> {
  const toggle = drawToggle(page)
  await toggle.click()
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
}

async function dragMark(
  page: Page,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  hold = false
): Promise<void> {
  const box = await imageBox(page)
  const from = {
    x: box.x + box.width * fromX,
    y: box.y + box.height * fromY,
  }
  const to = { x: box.x + box.width * toX, y: box.y + box.height * toY }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: shared.scenarios.interactionSteps })
  await page.mouse.move(to.x, to.y, { steps: shared.scenarios.interactionSteps })
  if (!hold) await page.mouse.up()
}

async function clickImage(page: Page, nx: number, ny: number): Promise<void> {
  const box = await imageBox(page)
  await page.mouse.click(box.x + box.width * nx, box.y + box.height * ny)
}

async function computed(
  locator: Locator,
  property: "outlineColor" | "backgroundColor" | "borderRadius"
): Promise<string> {
  return locator.evaluate((element, name) => {
    const style = getComputedStyle(element)
    if (name === "outlineColor") return style.outlineColor
    if (name === "backgroundColor") return style.backgroundColor
    return style.borderRadius
  }, property)
}

async function hasClass(locator: Locator, name: string): Promise<boolean> {
  return locator.evaluate((element, className) => element.classList.contains(className), name)
}

function percentValue(value: string): number {
  if (!value.endsWith("%")) throw new Error("expected a percentage: " + value)
  return Number(value.slice(0, -1)) / 100
}

interface BoxStyle {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

async function boxStyle(locator: Locator): Promise<BoxStyle> {
  const style = await locator.evaluate((element) => {
    if (!(element instanceof HTMLElement)) throw new Error("not an HTML element")
    return {
      left: element.style.left,
      top: element.style.top,
      width: element.style.width,
      height: element.style.height,
    }
  })
  return {
    left: percentValue(style.left),
    top: percentValue(style.top),
    width: percentValue(style.width),
    height: percentValue(style.height),
  }
}

function validBox(style: BoxStyle): { x: number; y: number; w: number; h: number } {
  return { x: style.left, y: style.top, w: style.width, h: style.height }
}

async function swatchColor(page: Page, name: string): Promise<string> {
  return computed(
    page.getByRole("button", { name, exact: true }).locator("span"),
    "backgroundColor"
  )
}

async function expectActiveOnly(
  page: Page,
  groupLabel: string,
  activeName: string
): Promise<void> {
  const group = page.locator('[aria-label="' + groupLabel + '"]')
  const pressed = group.locator('[aria-pressed="true"]')
  await expect(pressed).toHaveCount(1)
  await expect(pressed).toHaveAttribute("aria-label", activeName)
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

test("agent mark stands on its exact normalized box with matching number, colour and sentence", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openFixture(page)
  const box = await imageBox(page)
  const frame = frameOf(page, 1)
  await expect(frame).toBeVisible()

  const style = await boxStyle(frame)
  expect(style.left).toBe(0.1)
  expect(style.top).toBe(0.2)
  expect(style.width).toBe(0.3)
  expect(style.height).toBe(0.4)

  const frameBox = await frame.boundingBox()
  if (frameBox === null) throw new Error("missing frame box")
  expect(Math.abs(frameBox.x - (box.x + box.width * 0.1))).toBeLessThan(suite.frameTolerancePx)
  expect(Math.abs(frameBox.y - (box.y + box.height * 0.2))).toBeLessThan(suite.frameTolerancePx)
  expect(Math.abs(frameBox.width - box.width * 0.3)).toBeLessThan(suite.frameTolerancePx)
  expect(Math.abs(frameBox.height - box.height * 0.4)).toBeLessThan(suite.frameTolerancePx)

  const frameBadge = frame.locator('[data-slot="badge"]')
  await expect(frameBadge).toHaveText("1")
  const list = listOf(page)
  const row = list.getByRole("listitem").filter({ hasText: "Az agent eredeti mondata." })
  await expect(row).toHaveCount(1)
  const rowBadge = row.locator('[data-slot="badge"]')
  await expect(rowBadge).toHaveText("1")
  await expect(row).toContainText("Agent · Utána")
  await expect(row).toContainText("Az agent eredeti mondata.")

  expect(await hasClass(frame, "outline-mark-purple")).toBe(true)
  expect(await hasClass(frameBadge, "bg-mark-purple")).toBe(true)
  expect(await hasClass(rowBadge, "bg-mark-purple")).toBe(true)
  expect(await computed(frame, "outlineColor")).toBe(
    await computed(rowBadge, "backgroundColor")
  )
  expect(await computed(frameBadge, "backgroundColor")).toBe(
    await computed(rowBadge, "backgroundColor")
  )

  await page.screenshot({ path: join(evidenceFolder, "mark-list.png") })
})

test("defaults colourless and new marks to blue, shows the pickers and saves a blue rectangle", async ({
  page,
}) => {
  await openFixture(page)
  const colourlessFrame = frameOf(page, 2)
  const colourlessRow = listOf(page)
    .getByRole("listitem")
    .filter({ hasText: "Szín nélküli agent jelölés." })
  expect(await hasClass(colourlessFrame, "outline-mark-blue")).toBe(true)
  expect(
    await hasClass(colourlessFrame.locator('[data-slot="badge"]'), "bg-mark-blue")
  ).toBe(true)
  expect(
    await hasClass(colourlessRow.locator('[data-slot="badge"]'), "bg-mark-blue")
  ).toBe(true)

  await openDrawing(page)
  await dragMark(page, 0.55, 0.55, 0.85, 0.85)
  const note = noteField(page)
  await expect(note).toBeVisible()
  await expect(note).toBeFocused()
  await expect(note).toHaveValue("")

  const draft = page.locator("[data-mark-draft]")
  await expect(draft).toBeVisible()
  expect(await hasClass(draft, "outline-mark-blue")).toBe(true)
  expect(await hasClass(draft, "rounded-[50%]")).toBe(false)

  const blue = await swatchColor(page, "Kék")
  expect(await computed(draft, "outlineColor")).toBe(blue)
  expect(await computed(colourlessFrame, "outlineColor")).toBe(blue)
  expect(
    await computed(colourlessRow.locator('[data-slot="badge"]'), "backgroundColor")
  ).toBe(blue)

  const colorGroup = page.locator('[aria-label="A jelölés színe"]')
  const colorNames = await colorGroup
    .locator("button")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")))
  expect(colorNames).toEqual(["Piros", "Kék", "Zöld", "Sárga", "Lila"])
  await expectActiveOnly(page, "A jelölés színe", "Kék")
  const shapeGroup = page.locator('[aria-label="A jelölés alakja"]')
  const shapeNames = await shapeGroup
    .locator("button")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")))
  expect(shapeNames).toEqual(["Téglalap", "Kör"])
  await expectActiveOnly(page, "A jelölés alakja", "Téglalap")

  const noteBox = await note.boundingBox()
  const colorBox = await colorGroup.boundingBox()
  const shapeBox = await shapeGroup.boundingBox()
  const save = saveButton(page)
  const saveBox = await save.boundingBox()
  if (noteBox === null || colorBox === null || shapeBox === null || saveBox === null) {
    throw new Error("missing form boxes")
  }
  expect(colorBox.y).toBeGreaterThanOrEqual(noteBox.y + noteBox.height - 1)
  expect(shapeBox.y).toBeGreaterThanOrEqual(noteBox.y + noteBox.height - 1)
  expect(saveBox.y).toBeGreaterThanOrEqual(noteBox.y + noteBox.height - 1)
  await expect(save).toBeDisabled()
  await expect(cancelButton(page)).toBeVisible()

  await note.fill("Alapértelmezett kék téglalap.")
  await expect(save).toBeEnabled()
  await save.click()
  await expect(frameOf(page, 3)).toBeVisible()
  const state = await storedState(page)
  expect(state.markers).toHaveLength(3)
  const saved = state.markers.find((mark) => mark.author === "user")
  if (saved === undefined) throw new Error("missing saved mark")
  expect(saved.note).toBe("Alapértelmezett kék téglalap.")
  expect(saved.color).toBe("blue")
  expect(saved.shape).toBe("rect")
  expect(saved.x).toBeCloseTo(0.55, shared.scenarios.coordinateDigits)
  expect(saved.y).toBeCloseTo(0.55, shared.scenarios.coordinateDigits)
  expect(saved.w).toBeCloseTo(0.3, shared.scenarios.coordinateDigits)
  expect(saved.h).toBeCloseTo(0.3, shared.scenarios.coordinateDigits)
  expect(await hasClass(frameOf(page, 3), "outline-mark-blue")).toBe(true)
  expect(await hasClass(frameOf(page, 3), "rounded-[50%]")).toBe(false)
})

test("draws a yellow ellipse preview before pointer release, focuses note, ignores click and redraws keeping note", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openFixture(page)
  await openDrawing(page)
  await dragMark(page, 0.1, 0.55, 0.4, 0.85)
  const note = noteField(page)
  await expect(note).toBeFocused()
  const draft = page.locator("[data-mark-draft]")
  const firstStyle = await boxStyle(draft)
  expect(await hasClass(draft, "outline-mark-blue")).toBe(true)
  expect(await hasClass(draft, "rounded-[50%]")).toBe(false)

  await note.fill("Az ár és a gomb között kevés a hely.")
  await page.getByRole("button", { name: "Sárga", exact: true }).click()
  await page.getByRole("button", { name: "Kör", exact: true }).click()
  await expectActiveOnly(page, "A jelölés színe", "Sárga")
  await expectActiveOnly(page, "A jelölés alakja", "Kör")
  const yellow = await swatchColor(page, "Sárga")
  expect(await hasClass(draft, "outline-mark-yellow")).toBe(true)
  expect(await hasClass(draft, "rounded-[50%]")).toBe(true)
  expect(await computed(draft, "outlineColor")).toBe(yellow)
  expect(await computed(draft, "borderRadius")).not.toBe("0px")

  await dragMark(page, 0.5, 0.5, 0.85, 0.85, true)
  const preview = page.locator("[data-mark-preview]")
  await expect(preview).toBeVisible()
  expect(await hasClass(preview, "outline-mark-yellow")).toBe(true)
  expect(await hasClass(preview, "rounded-[50%]")).toBe(true)
  expect(await computed(preview, "outlineColor")).toBe(yellow)
  expect(await computed(preview, "borderRadius")).not.toBe("0px")
  expect(await boxStyle(draft)).toEqual(firstStyle)
  await page.screenshot({ path: join(evidenceFolder, "mark-drag-yellow.png") })

  await page.mouse.up()
  await expect(preview).toHaveCount(0)
  await expect(note).toBeFocused()
  await expect(note).toHaveValue("Az ár és a gomb között kevés a hely.")
  const redrawnStyle = await boxStyle(draft)
  expect(redrawnStyle).not.toEqual(firstStyle)
  expect(redrawnStyle.left).toBeCloseTo(0.5, shared.scenarios.coordinateDigits)
  expect(redrawnStyle.top).toBeCloseTo(0.5, shared.scenarios.coordinateDigits)
  expect(redrawnStyle.width).toBeCloseTo(0.35, shared.scenarios.coordinateDigits)
  expect(redrawnStyle.height).toBeCloseTo(0.35, shared.scenarios.coordinateDigits)
  expect(await hasClass(draft, "outline-mark-yellow")).toBe(true)
  expect(await hasClass(draft, "rounded-[50%]")).toBe(true)

  await clickImage(page, 0.75, 0.2)
  expect(await boxStyle(draft)).toEqual(redrawnStyle)
  await expect(note).toHaveValue("Az ár és a gomb között kevés a hely.")
})

test("saves and reloads exact colour, shape, note and last drag coordinates", async ({
  page,
}) => {
  await openFixture(page)
  await openDrawing(page)
  await dragMark(page, 0.1, 0.55, 0.4, 0.85)
  await noteField(page).fill("Mentett sárga ellipszis.")
  await page.getByRole("button", { name: "Sárga", exact: true }).click()
  await page.getByRole("button", { name: "Kör", exact: true }).click()
  await dragMark(page, 0.5, 0.5, 0.85, 0.85)
  const draft = page.locator("[data-mark-draft]")
  const drawn = validBox(await boxStyle(draft))
  const yellow = await computed(draft, "outlineColor")
  await saveButton(page).click()
  await expect(frameOf(page, 3)).toBeVisible()

  const stored = await storedState(page)
  expect(stored.markers).toHaveLength(3)
  const saved = stored.markers.find((mark) => mark.author === "user")
  if (saved === undefined) throw new Error("missing saved mark")
  expect(saved.color).toBe("yellow")
  expect(saved.shape).toBe("ellipse")
  expect(saved.note).toBe("Mentett sárga ellipszis.")
  expect(saved.x).toBeCloseTo(drawn.x, suite.savedDigits)
  expect(saved.y).toBeCloseTo(drawn.y, suite.savedDigits)
  expect(saved.w).toBeCloseTo(drawn.w, suite.savedDigits)
  expect(saved.h).toBeCloseTo(drawn.h, suite.savedDigits)

  await page.reload()
  await page.waitForSelector(
    '[data-testid="image-marks-fixture"][data-ready="true"]'
  )
  const reloaded = frameOf(page, 3)
  await expect(reloaded).toBeVisible()
  expect(await hasClass(reloaded, "outline-mark-yellow")).toBe(true)
  expect(await hasClass(reloaded, "rounded-[50%]")).toBe(true)
  expect(await computed(reloaded, "outlineColor")).toBe(yellow)
  expect(await computed(reloaded, "borderRadius")).not.toBe("0px")
  const row = listOf(page)
    .getByRole("listitem")
    .filter({ hasText: "Mentett sárga ellipszis." })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText("Te · Utána")
  expect(
    await computed(row.locator('[data-slot="badge"]'), "backgroundColor")
  ).toBe(yellow)

  const style = await boxStyle(reloaded)
  expect(style.left).toBeCloseTo(saved.x, suite.savedDigits)
  expect(style.top).toBeCloseTo(saved.y, suite.savedDigits)
  expect(style.width).toBeCloseTo(saved.w, suite.savedDigits)
  expect(style.height).toBeCloseTo(saved.h, suite.savedDigits)
  const box = await imageBox(page)
  const frameBox = await reloaded.boundingBox()
  if (frameBox === null) throw new Error("missing reloaded frame box")
  expect(Math.abs((frameBox.x - box.x) / box.width - saved.x)).toBeLessThan(suite.relativeTolerance)
  expect(Math.abs((frameBox.y - box.y) / box.height - saved.y)).toBeLessThan(suite.relativeTolerance)
  expect(Math.abs(frameBox.width / box.width - saved.w)).toBeLessThan(suite.relativeTolerance)
  expect(Math.abs(frameBox.height / box.height - saved.h)).toBeLessThan(suite.relativeTolerance)
})

test("disables save for an empty or whitespace-only note and leaves stored marks unchanged", async ({
  page,
}) => {
  await openFixture(page)
  const writes = trackMarkWrites(page)
  await openDrawing(page)
  await dragMark(page, 0.5, 0.5, 0.85, 0.85)
  const note = noteField(page)
  const save = saveButton(page)
  await expect(note).toHaveValue("")
  await expect(save).toBeDisabled()

  await note.fill("   \t \n  ")
  await expect(save).toBeDisabled()
  await page.locator("form").evaluate((form) => {
    if (!(form instanceof HTMLFormElement)) throw new Error("missing form")
    form.requestSubmit()
  })
  await nextFrame(page)
  expect(writes).toEqual([])
  const state = await storedState(page)
  expect(state.markers).toHaveLength(2)
  expect(state.markers.every((mark) => mark.author === "agent")).toBe(true)
})

test("edits own mark keeping coordinates while agent rows have no edit or delete control", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openFixture(page)
  await openDrawing(page)
  await dragMark(page, 0.5, 0.5, 0.85, 0.85)
  await noteField(page).fill("Saját megjegyzés.")
  await saveButton(page).click()
  await expect(frameOf(page, 3)).toBeVisible()

  const list = listOf(page)
  for (const note of ["Az agent eredeti mondata.", "Szín nélküli agent jelölés."]) {
    const agentRow = list.getByRole("listitem").filter({ hasText: note })
    await expect(agentRow).toHaveCount(1)
    await expect(
      agentRow.getByRole("button", { name: /szerkesztése|törlése/ })
    ).toHaveCount(0)
  }
  const ownRow = list.getByRole("listitem").filter({ hasText: "Saját megjegyzés." })
  await expect(ownRow).toHaveCount(1)
  await expect(
    ownRow.getByRole("button", { name: "3. jelölés szerkesztése" })
  ).toBeVisible()
  await expect(
    ownRow.getByRole("button", { name: "3. jelölés törlése" })
  ).toBeVisible()
  const before = await storedState(page)
  const beforeMark = before.markers.find((mark) => mark.author === "user")
  if (beforeMark === undefined) throw new Error("missing own mark")
  const beforeStyle = await boxStyle(frameOf(page, 3))

  await page.getByRole("button", { name: "3. jelölés szerkesztése" }).click()
  const editor = page.getByRole("textbox", { name: "A 3. jelölés szövege" })
  await expect(editor).toBeVisible()
  await expect(editor).toBeFocused()
  await expect(editor).toHaveValue("Saját megjegyzés.")
  await expectActiveOnly(page, "A jelölés színe", "Kék")
  await expectActiveOnly(page, "A jelölés alakja", "Téglalap")
  await page.screenshot({ path: join(evidenceFolder, "mark-edit.png") })

  await editor.fill("Módosított saját megjegyzés.")
  await page.getByRole("button", { name: "Zöld", exact: true }).click()
  await page.getByRole("button", { name: "Kör", exact: true }).click()
  await saveButton(page).click()
  await expect(
    list.getByRole("listitem").filter({ hasText: "Módosított saját megjegyzés." })
  ).toHaveCount(1)

  const after = await storedState(page)
  const afterMark = after.markers.find((mark) => mark.author === "user")
  if (afterMark === undefined) throw new Error("missing edited mark")
  expect(afterMark.id).toBe(beforeMark.id)
  expect(afterMark.note).toBe("Módosított saját megjegyzés.")
  expect(afterMark.color).toBe("green")
  expect(afterMark.shape).toBe("ellipse")
  expect(afterMark.x).toBe(beforeMark.x)
  expect(afterMark.y).toBe(beforeMark.y)
  expect(afterMark.w).toBe(beforeMark.w)
  expect(afterMark.h).toBe(beforeMark.h)
  expect(await boxStyle(frameOf(page, 3))).toEqual(beforeStyle)
  expect(await hasClass(frameOf(page, 3), "outline-mark-green")).toBe(true)
  expect(await hasClass(frameOf(page, 3), "rounded-[50%]")).toBe(true)

  await page.getByRole("button", { name: "3. jelölés törlése" }).click()
  await expect(frameOf(page, 3)).toHaveCount(0)
  const deleted = await storedState(page)
  expect(deleted.markers).toHaveLength(2)
  expect(deleted.markers.every((mark) => mark.author === "agent")).toBe(true)
})

test("cancels a new draft with zero save calls, restores focus and leaves the agent mark unchanged", async ({
  page,
}) => {
  await openFixture(page)
  const before = await storedState(page)
  const agentBefore = before.markers.find((mark) => mark.n === 1)
  if (agentBefore === undefined) throw new Error("missing agent mark")
  const agentStyle = await boxStyle(frameOf(page, 1))
  const writes = trackMarkWrites(page)
  await openDrawing(page)
  await dragMark(page, 0.5, 0.5, 0.85, 0.85)
  await noteField(page).fill("Eldobandó piszkozat.")
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await cancelButton(page).click()
  await expect(page.locator("[data-mark-draft]")).toHaveCount(0)
  await expect(drawToggle(page)).toHaveAttribute("aria-pressed", "false")
  await expect(drawToggle(page)).toBeFocused()
  await nextFrame(page)
  expect(writes).toEqual([])

  const after = await storedState(page)
  expect(after.markers).toEqual(before.markers)
  const agentAfter = after.markers.find((mark) => mark.n === 1)
  expect(agentAfter).toEqual(agentBefore)
  expect(await boxStyle(frameOf(page, 1))).toEqual(agentStyle)
})
