import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"
import {
  goldenFile,
  isVideoMarksGolden,
  type VideoMarksGolden,
} from "./golden.ts"

const evidenceFolder = fileURLToPath(
  new URL("../../../../docs/evidence/issue-49/", import.meta.url)
)

interface ServeLine {
  readonly url: string
}

interface StoredMark {
  readonly id: string
  readonly n: number
  readonly author: string
  readonly note: string
  readonly time?: number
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
let golden: VideoMarksGolden

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  return (
    typeof Object.entries(value).find(([key]) => key === "url")?.[1] ===
    "string"
  )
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

function readOptionalNumber(value: unknown, name: string): number | undefined {
  const field = readOptionalField(value, name)
  if (field === undefined) return undefined
  if (typeof field !== "number") throw new Error("field is not a number: " + name)
  return field
}

function parseMark(raw: unknown): StoredMark {
  const color = readOptionalString(raw, "color")
  const shape = readOptionalString(raw, "shape")
  const time = readOptionalNumber(raw, "time")
  return {
    id: readString(raw, "id"),
    n: readNumber(raw, "n"),
    author: readString(raw, "author"),
    note: readString(raw, "note"),
    ...(time === undefined ? {} : { time }),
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
  service = await startService("packages/test-kit/browser/video-marks/serve.ts")
  if (!isServeLine(service.line)) {
    throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  }
  baseUrl = service.line.url
  const value: unknown = JSON.parse(await readFile(goldenFile, "utf8"))
  if (!isVideoMarksGolden(value)) {
    throw new Error("the video marks golden is invalid")
  }
  golden = value
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service?.stop()
})

async function openVideo(page: Page, query = ""): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto(`${baseUrl}/?review=r-skeleton-video${query}`)
  await page.waitForSelector('[data-testid="video-workspace"]', {
    timeout: 20000,
  })
  await page.waitForFunction(() => {
    const video = document.querySelector("video")
    return (
      video !== null &&
      video.readyState >= 2 &&
      Number.isFinite(video.duration) &&
      video.duration > 0
    )
  })
}

async function videoState(page: Page): Promise<{
  paused: boolean
  currentTime: number
  duration: number
  videoWidth: number
  videoHeight: number
}> {
  return page.evaluate(() => {
    const video = document.querySelector("video")
    if (!video) throw new Error("missing video element")
    return {
      paused: video.paused,
      currentTime: video.currentTime,
      duration: video.duration,
      videoWidth: video.videoWidth,
      videoHeight: video.videoHeight,
    }
  })
}

async function waitForSeek(page: Page, expectedTime: number): Promise<void> {
  await expect
    .poll(async () => (await videoState(page)).currentTime, {
      message: `waiting for video currentTime near ${String(expectedTime)}`,
    })
    .toBeCloseTo(expectedTime, 2)
}

async function storedState(page: Page): Promise<StoredState> {
  const reviewId = await page
    .getByTestId("review-marks")
    .getAttribute("data-review-id")
  if (reviewId === null || reviewId === "") {
    throw new Error("missing fixture review id")
  }
  const response = await page.request.get(
    `${baseUrl}/fixture/state/${encodeURIComponent(reviewId)}`
  )
  expect(response.status()).toBe(200)
  const value: unknown = await response.json()
  return parseState(value)
}

function trackMarkWrites(page: Page): string[] {
  const writes: string[] = []
  page.on("request", (request) => {
    const method = request.method()
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return
    const path = new URL(request.url()).pathname
    if (/^\/api\/reviews\/[^/]+\/markers/.test(path)) {
      writes.push(`${method} ${path}`)
    }
  })
  return writes
}

function currentTimeLabel(page: Page): Locator {
  return page.getByTestId("video-current-time")
}

function timeline(page: Page): Locator {
  return page.getByRole("group", { name: "Idővonal" })
}

function markList(page: Page): Locator {
  return page.getByRole("list", { name: "Jelölések" })
}

function markHereButton(page: Page): Locator {
  return page.getByRole("button", { name: "Jelölés ide", exact: true })
}

function prevFrameButton(page: Page): Locator {
  return page.getByRole("button", { name: "Előző kocka", exact: true })
}

function nextFrameButton(page: Page): Locator {
  return page.getByRole("button", { name: "Következő kocka", exact: true })
}

function noteField(page: Page): Locator {
  return page.getByRole("textbox", { name: "Mit látsz ennél a pillanatnál?" })
}

function saveButton(page: Page): Locator {
  return page.getByRole("button", { name: "Mentés", exact: true })
}

function cancelButton(page: Page): Locator {
  return page.getByRole("button", { name: "Mégse", exact: true })
}

function visibleFrames(page: Page): Locator {
  return page.locator(
    '[data-video-stage] > div[aria-hidden="true"][style]:not([data-mark-draft])'
  )
}

async function hasClass(locator: Locator, name: string): Promise<boolean> {
  return locator.evaluate(
    (element, className) => element.classList.contains(className),
    name
  )
}

async function dragOnVideo(
  page: Page,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): Promise<void> {
  const box = await page.locator("[data-video-stage]").boundingBox()
  if (box === null) throw new Error("missing video stage box")
  const from = {
    x: box.x + box.width * fromX,
    y: box.y + box.height * fromY,
  }
  const to = {
    x: box.x + box.width * toX,
    y: box.y + box.height * toY,
  }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
}

async function expectActiveOnly(
  page: Page,
  groupLabel: string,
  activeName: string
): Promise<void> {
  const group = page.locator(`[aria-label="${groupLabel}"]`)
  const pressed = group.locator('[aria-pressed="true"]')
  await expect(pressed).toHaveCount(1)
  await expect(pressed).toHaveAttribute("aria-label", activeName)
}

test("matches the plan picture state at 1440 x 900: paused sample frame, timeline and 2.5s and 3s marker labels", async ({
  page,
}) => {
  await page.setViewportSize({
    width: golden.viewport.width,
    height: golden.viewport.height,
  })
  await openVideo(page)

  const state = await videoState(page)
  expect(state.paused).toBe(true)
  expect(state.currentTime).toBe(golden.pausedTime)
  expect(state.duration).toBeGreaterThan(3)
  expect(state.videoWidth).toBeGreaterThan(0)
  expect(state.videoHeight).toBeGreaterThan(0)

  const frameSample = await page.evaluate(() => {
    const video = document.querySelector("video")
    if (!video) return null
    const canvas = document.createElement("canvas")
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext("2d")
    if (!context) return null
    context.drawImage(video, 0, 0)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let min = 255
    let max = 0
    for (let i = 0; i < data.length; i += 4) {
      const luma = Math.round(
        0.299 * (data[i] ?? 0) +
          0.587 * (data[i + 1] ?? 0) +
          0.114 * (data[i + 2] ?? 0)
      )
      if (luma < min) min = luma
      if (luma > max) max = luma
    }
    return { width: canvas.width, height: canvas.height, contrast: max - min }
  })
  expect(frameSample).not.toBeNull()
  expect(frameSample?.contrast ?? 0).toBeGreaterThan(20)

  await expect(currentTimeLabel(page)).toHaveText(
    `Aktuális idő: ${golden.formattedTime}`
  )
  for (const label of golden.frameButtons) {
    await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible()
  }
  await expect(markHereButton(page)).toBeVisible()

  const track = timeline(page)
  await expect(track).toBeVisible()
  const trackMarkers = track.getByRole("button")
  await expect(trackMarkers).toHaveCount(golden.markers.length)

  const lefts: number[] = []
  for (const [index, expected] of golden.markers.entries()) {
    const button = trackMarkers.nth(index)
    await expect(button).toHaveAttribute("aria-label", expected.trackLabel)
    const box = await button.boundingBox()
    const trackBox = await track.boundingBox()
    if (box === null || trackBox === null) throw new Error("missing track box")
    const center = box.x + box.width / 2 - trackBox.x
    const ratio = center / trackBox.width
    expect(ratio).toBeCloseTo(expected.time / state.duration, 1)
    lefts.push(ratio)

    const row = markList(page)
      .getByRole("listitem")
      .filter({ hasText: expected.note })
    await expect(row).toHaveCount(1)
    await expect(row).toContainText(`Agent`)
    await expect(row).toContainText(expected.formattedTime)
  }
  expect(lefts[0] ?? 1).toBeLessThan(lefts[1] ?? 0)
})

test("jumps to 2.5s and 3s on agent marks and steps 1/30s per frame clamping at 0 and file length", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openVideo(page)

  const list = markList(page)
  const firstRow = list
    .getByRole("listitem")
    .filter({ hasText: "A három szürke kocka nem követi a kártyák alakját." })
    .getByRole("button")
  const secondRow = list
    .getByRole("listitem")
    .filter({
      hasText: "Itt ugrik a tartalom: a kártya magasabb lesz, mint a helyőrző.",
    })
    .getByRole("button")

  await firstRow.click()
  await waitForSeek(page, 2.5)
  expect((await videoState(page)).paused).toBe(true)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:02,5")
  await expect(firstRow).toHaveAttribute("aria-current", "true")

  await secondRow.click()
  await waitForSeek(page, 3)
  expect((await videoState(page)).paused).toBe(true)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:03,0")
  await expect(secondRow).toHaveAttribute("aria-current", "true")

  await page.screenshot({ path: join(evidenceFolder, "video-time.png") })

  const track = timeline(page)
  await track.getByRole("button", { name: "1. jelölés, 0:02,5" }).click()
  await waitForSeek(page, 2.5)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:02,5")

  await track.getByRole("button", { name: "2. jelölés, 0:03,0" }).click()
  await waitForSeek(page, 3)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:03,0")

  await nextFrameButton(page).click()
  await waitForSeek(page, 3 + 1 / 30)

  await prevFrameButton(page).click()
  await waitForSeek(page, 3)

  await page.evaluate(() => {
    const video = document.querySelector("video")
    if (video) video.currentTime = 0
  })
  await waitForSeek(page, 0)
  await prevFrameButton(page).click()
  expect((await videoState(page)).currentTime).toBe(0)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:00,0")

  const { duration } = await videoState(page)
  await page.evaluate((end) => {
    const video = document.querySelector("video")
    if (video) video.currentTime = end
  }, duration)
  await waitForSeek(page, duration)
  await nextFrameButton(page).click()
  expect((await videoState(page)).currentTime).toBeCloseTo(duration, 4)
})

test("steps one frame back and forward on comma and period in Media Player while paused", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openVideo(page)

  await timeline(page)
    .getByRole("button", { name: "2. jelölés, 0:03,0" })
    .click()
  await waitForSeek(page, 3)

  const playerPlay = page.locator('[data-slot="media-player-play"]')
  await playerPlay.focus()
  await expect(playerPlay).toBeFocused()

  await page.keyboard.press(".")
  await waitForSeek(page, 3 + 1 / 30)

  await page.keyboard.press(",")
  await waitForSeek(page, 3)
})

test("pauses on Jelölés ide, focuses note, keeps focus after drag, shows colour and shape controls, and closes on Esc returning focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openVideo(page, "&marks=server")
  const writes = trackMarkWrites(page)

  await page.locator('[data-slot="media-player-play"]').click()
  await page.waitForFunction(() => {
    const video = document.querySelector("video")
    return video !== null && !video.paused && video.currentTime > 0
  })

  await markHereButton(page).click()
  expect((await videoState(page)).paused).toBe(true)

  const note = noteField(page)
  await expect(note).toBeVisible()
  await expect(note).toBeFocused()
  await expect(saveButton(page)).toBeDisabled()
  await expect(cancelButton(page)).toBeVisible()

  await expect(page.getByRole("button", { name: "Téglalap", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Kör", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Piros", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Kék", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Zöld", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Sárga", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Lila", exact: true })).toBeVisible()

  await dragOnVideo(page, 0.15, 0.25, 0.45, 0.65)
  await expect(page.locator("[data-mark-draft]")).toBeVisible()
  await expect(note).toBeFocused()

  await note.fill("Félkész jelölés, amit Esc-kel bezárunk.")
  await page.keyboard.press("Escape")
  await expect(note).toHaveCount(0)
  await expect(markHereButton(page)).toBeFocused()

  await markHereButton(page).click()
  await expect(note).toBeFocused()
  await page.getByRole("button", { name: "Kör", exact: true }).focus()
  await page.keyboard.press("Escape")
  await expect(note).toHaveCount(0)
  await expect(markHereButton(page)).toBeFocused()
  expect(writes).toEqual([])
})

test("saves red rectangle at 3s, hides frame two frames later, edits to green ellipse, and saves separate frameless mark without colour or shape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await openVideo(page, "&marks=server")

  await timeline(page)
    .getByRole("button", { name: "2. jelölés, 0:03,0" })
    .click()
  await waitForSeek(page, 3)

  await markHereButton(page).click()
  const note = noteField(page)
  await expect(note).toBeFocused()

  await page.getByRole("button", { name: "Piros", exact: true }).click()
  await page.getByRole("button", { name: "Téglalap", exact: true }).click()
  await expectActiveOnly(page, "A jelölés színe", "Piros")
  await expectActiveOnly(page, "A jelölés alakja", "Téglalap")

  await dragOnVideo(page, 0.2, 0.3, 0.55, 0.7)
  await expect(note).toBeFocused()
  const framedNote = "Piros téglalap a harmadik másodpercnél."
  await note.fill(framedNote)
  await saveButton(page).click()
  await expect(note).toHaveCount(0)

  const frames = visibleFrames(page)
  await expect(frames).toHaveCount(1)
  expect(await hasClass(frames.first(), "outline-mark-red")).toBe(true)
  expect(await hasClass(frames.first(), "rounded-[50%]")).toBe(false)

  const stateAfterFramed = await storedState(page)
  const savedFramed = stateAfterFramed.markers.find(
    (mark) => mark.author === "user"
  )
  if (savedFramed === undefined) throw new Error("missing saved framed mark")
  expect(savedFramed.color).toBe("red")
  expect(savedFramed.shape).toBe("rect")
  expect(savedFramed.time).toBe(3)
  expect(savedFramed.x).toBeCloseTo(0.2, 2)
  expect(savedFramed.y).toBeCloseTo(0.3, 2)
  expect(savedFramed.w).toBeCloseTo(0.35, 2)
  expect(savedFramed.h).toBeCloseTo(0.4, 2)
  expect(savedFramed.note).toBe(framedNote)

  await page.locator("[data-video-stage]").scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(evidenceFolder, "video-framed.png") })

  await nextFrameButton(page).click()
  await waitForSeek(page, 3 + 1 / 30)
  await nextFrameButton(page).click()
  await waitForSeek(page, 3 + 2 / 30)

  await expect(visibleFrames(page)).toHaveCount(0)
  const framedRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: framedNote })
  await expect(framedRow).toHaveCount(1)
  await expect(framedRow).toContainText("Te")
  await expect(framedRow).toContainText("0:03,0")
  await expect(framedRow).toContainText("kerettel")

  await page.locator("[data-video-stage]").scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(evidenceFolder, "video-later.png") })

  for (const agentNote of [
    "A három szürke kocka nem követi a kártyák alakját.",
    "Itt ugrik a tartalom: a kártya magasabb lesz, mint a helyőrző.",
  ]) {
    const agentRow = markList(page)
      .getByRole("listitem")
      .filter({ hasText: agentNote })
    await expect(
      agentRow.getByRole("button", { name: /szerkesztése|törlése/ })
    ).toHaveCount(0)
  }

  await framedRow
    .getByRole("button", { name: `${String(savedFramed.n)}. jelölés szerkesztése` })
    .click()
  const editor = page.getByRole("textbox", {
    name: `A ${String(savedFramed.n)}. jelölés szövege`,
  })
  await expect(editor).toBeFocused()
  await expectActiveOnly(page, "A jelölés színe", "Piros")
  await expectActiveOnly(page, "A jelölés alakja", "Téglalap")

  await page.getByRole("button", { name: "Zöld", exact: true }).click()
  await page.getByRole("button", { name: "Kör", exact: true }).click()
  await saveButton(page).click()
  await expect(editor).toHaveCount(0)

  const stateAfterEdit = await storedState(page)
  const editedFramed = stateAfterEdit.markers.find(
    (mark) => mark.id === savedFramed.id
  )
  if (editedFramed === undefined) throw new Error("missing edited framed mark")
  expect(editedFramed.color).toBe("green")
  expect(editedFramed.shape).toBe("ellipse")
  expect(editedFramed.time).toBe(savedFramed.time)
  expect(editedFramed.note).toBe(framedNote)
  expect(editedFramed.x).toBe(savedFramed.x)
  expect(editedFramed.y).toBe(savedFramed.y)
  expect(editedFramed.w).toBe(savedFramed.w)
  expect(editedFramed.h).toBe(savedFramed.h)

  await timeline(page)
    .getByRole("button", { name: "2. jelölés, 0:03,0" })
    .click()
  await waitForSeek(page, 3)
  await expect(visibleFrames(page)).toHaveCount(1)
  expect(await hasClass(visibleFrames(page).first(), "outline-mark-green")).toBe(
    true
  )
  expect(await hasClass(visibleFrames(page).first(), "rounded-[50%]")).toBe(true)

  await timeline(page)
    .getByRole("button", { name: "1. jelölés, 0:02,5" })
    .click()
  await waitForSeek(page, 2.5)
  await markHereButton(page).click()
  const framelessNote = "Keret nélküli időpont-jelölés 2,5 másodpercnél."
  await noteField(page).fill(framelessNote)
  await saveButton(page).click()
  await expect(noteField(page)).toHaveCount(0)

  const stateAfterFrameless = await storedState(page)
  const savedFrameless = stateAfterFrameless.markers.find(
    (mark) => mark.note === framelessNote
  )
  if (savedFrameless === undefined) {
    throw new Error("missing saved frameless mark")
  }
  expect(savedFrameless.time).toBe(2.5)
  expect(savedFrameless.note).toBe(framelessNote)
  expect(savedFrameless.color).toBeUndefined()
  expect(savedFrameless.shape).toBeUndefined()
  expect(savedFrameless.x).toBe(0)
  expect(savedFrameless.y).toBe(0)
  expect(savedFrameless.w).toBe(0)
  expect(savedFrameless.h).toBe(0)

  const framelessRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: framelessNote })
  await expect(framelessRow).toHaveCount(1)
  await expect(framelessRow).toContainText("Te")
  await expect(framelessRow).toContainText("0:02,5")
  await expect(framelessRow).not.toContainText("kerettel")

  await framelessRow
    .getByRole("button", {
      name: `${String(savedFrameless.n)}. jelölés szerkesztése`,
    })
    .click()
  await expect(
    page.getByRole("textbox", {
      name: `A ${String(savedFrameless.n)}. jelölés szövege`,
    })
  ).toBeFocused()
  await expect(page.locator('[aria-label="A jelölés színe"]')).toHaveCount(0)
  await expect(page.locator('[aria-label="A jelölés alakja"]')).toHaveCount(0)
  await cancelButton(page).click()
})
