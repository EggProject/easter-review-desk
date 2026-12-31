import { isServeLine } from "@easter-review-desk/browser-harness/guards"
import { config as web } from "@easter-review-desk/review-state/config"
import { rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { mediaPrefix, mediaRoutes } from "@easter-review-desk/http-contract/media/group"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { evidencePath, suite } from "./config.ts"
import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, type Locator, type Page, type Route } from "@playwright/test"
import { test as baseTest } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import {
  goldenFile,
  isVideoMarksGolden,
  type VideoMarksGolden,
} from "./golden.ts"

const buttonStep = 1 / web.video.framesPerSecond
const allMarkerRequests = new RegExp(reviewsRoutes.saveMark.replace(":reviewId", ".+"), "u")
const evidenceFolder = evidencePath(suite.evidence)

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

let baseUrl = ""
let golden: VideoMarksGolden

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

// Start before the page fixture so Playwright disposes the context before the proxy.
const test = baseTest.extend<{ videoService: undefined }>({
  videoService: [async ({}, use) => {
    const service = await startService("packages/test-kit/browser/video-marks/serve.ts")
    try {
      if (!isServeLine(service.line)) {
        throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
      }
      baseUrl = service.line.url
      const value: unknown = JSON.parse(await readFile(goldenFile, "utf8"))
      if (!isVideoMarksGolden(value)) throw new Error("the video marks golden is invalid")
      golden = value
      await mkdir(evidenceFolder, { recursive: true })
      await use(undefined)
    } finally {
      await service.stop()
    }
  }, { auto: true }],
})

async function openWorkspace(page: Page, query = ""): Promise<void> {
  page.on("pageerror", (error) => {
    console.error("PAGEERROR:", error)
  })
  page.on("console", (message) => {
    if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
  })
  await page.emulateMedia({ colorScheme: shared.rendering.colorScheme })
  await page.goto(`${baseUrl}/?review=r-skeleton-video${query}`)
  await page.waitForSelector('[data-testid="video-workspace"]')
}

async function waitForRecording(page: Page): Promise<void> {
  await rendered(page, () => page.evaluate(() => {
    const video = document.querySelector("video")
    return (
      video !== null &&
      video.readyState >= 2 &&
      Number.isFinite(video.duration) &&
      video.duration > 0
    )
  }), Boolean)
}

async function openVideo(page: Page, query = ""): Promise<void> {
  await openWorkspace(page, query)
  await waitForRecording(page)
}

async function videoState(page: Page): Promise<{
  paused: boolean
  seeking: boolean
  readyState: number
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
      seeking: video.seeking,
      readyState: video.readyState,
      currentTime: video.currentTime,
      duration: video.duration,
      videoWidth: video.videoWidth,
      videoHeight: video.videoHeight,
    }
  })
}

async function waitForSeek(page: Page, expectedTime: number): Promise<void> {
  const state = await rendered(page, () => videoState(page), value =>
    !value.seeking && Math.abs(value.currentTime - expectedTime) < 0.5 * 10 ** -shared.scenarios.seekDigits)
  expect(state.currentTime, `waiting for video currentTime near ${String(expectedTime)}`).toBeCloseTo(expectedTime, shared.scenarios.seekDigits)
  expect(state.seeking).toBe(false)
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

async function refuseNextMarkSave(page: Page, reason: string): Promise<void> {
  const response = await page.request.post(`${baseUrl}/fixture/refuse-next-mark`, {
    data: { reason },
  })
  expect(response.status()).toBe(204)
}

/** Holds the video element's media requests back; the fixture's own marked copy passes through. */
async function holdVideoRequests(page: Page): Promise<{
  release: () => Promise<void>
}> {
  const held: Route[] = []
  await page.route(`**${mediaPrefix}**`, (route) => {
    if (route.request().headers()["x-fixture-prefetch"] !== undefined) {
      void route.continue()
      return
    }
    held.push(route)
  })
  return {
    release: async () => {
      for (const route of held) {
        await route.continue()
      }
      held.length = 0
      await page.unroute(`**${mediaPrefix}**`)
    },
  }
}

/** Holds every mark write back, so a save can be made to outlive its draft. */
async function holdMarkWrites(page: Page): Promise<{
  release: () => Promise<void>
}> {
  const held: Route[] = []
  await page.route(allMarkerRequests, (route) => {
    if (route.request().method() === "GET") {
      void route.continue()
      return
    }
    held.push(route)
  })
  return {
    release: async () => {
      for (const route of held) {
        await route.continue()
      }
      held.length = 0
      await page.unroute(allMarkerRequests)
    },
  }
}

/** Holds the answer of a mark save after the server stored it, so a refresh can overtake it. */
async function holdMarkPostResponse(page: Page): Promise<{
  pending: () => Promise<number>
  release: () => Promise<void>
}> {
  const received = Promise.withResolvers<undefined>()
  const held: Array<{
    route: Route
    response: Awaited<ReturnType<Route["fetch"]>>
  }> = []
  const pattern = new RegExp(reviewsRoutes.saveMark.replace(":reviewId", "[^/]+") + "$", "u")
  await page.route(pattern, async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue()
      return
    }
    const response = await route.fetch()
    held.push({ route, response })
    received.resolve(undefined)
  })
  return {
    pending: async () => {
      await received.promise
      return held.length
    },
    release: async () => {
      const pending = held.splice(0)
      for (const { route, response } of pending) {
        await route.fulfill({ response })
      }
      await page.unroute(pattern)
    },
  }
}

/** Asks the fixture for a fresh review snapshot, like a live update arriving at the screen. */
async function refreshFixture(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event("fixture-refresh"))
  })
}

/** Arms the fixture to send only this prefix of the streamed recording, holding the rest until release. */
async function holdMedia(
  page: Page,
  prefix: number
): Promise<{ release: () => Promise<void> }> {
  const armed = await page.request.post(`${baseUrl}/fixture/hold-media`, {
    data: { prefix },
  })
  expect(armed.status()).toBe(204)
  return {
    release: async () => {
      const released = await page.request.post(`${baseUrl}/fixture/release-media`)
      expect(released.status()).toBe(204)
    },
  }
}

async function waitForMetadata(page: Page): Promise<void> {
  await rendered(page, () => page.evaluate(() => {
    const video = document.querySelector("video")
    return (
      video !== null &&
      video.readyState >= 1 &&
      Number.isFinite(video.duration) &&
      video.duration > 0
    )
  }), Boolean)
}

interface PresentedFrame {
  readonly count: number
  readonly mediaTime: number
}

async function trackPresentedFrames(page: Page): Promise<{
  latest: () => Promise<PresentedFrame>
  waitForNext: (previous: PresentedFrame) => Promise<PresentedFrame>
}> {
  await page.evaluate(() => {
    const state = window
    state.presentedFrame = { count: 0, mediaTime: Number.NaN }
    const video = document.querySelector("video")
    if (!video || typeof video.requestVideoFrameCallback !== "function") return
    const watch = () => {
      video.requestVideoFrameCallback((_now, frame) => {
        const presented = window.presentedFrame
        if (presented !== undefined) {
          presented.count += 1
          presented.mediaTime = frame.mediaTime
          window.dispatchEvent(new Event("frame-presented"))
        }
        watch()
      })
    }
    watch()
  })
  const latest = (): Promise<PresentedFrame> =>
    page.evaluate(() => {
      const state = window
      return state.presentedFrame ?? { count: 0, mediaTime: Number.NaN }
    })
  return {
    latest,
    waitForNext: (previous) => rendered(page, latest, value => value.count > previous.count),
  }
}

interface PresentationHoldState {
  target: number | null
  held: Array<() => void>
}

declare global {
  interface Window {
    presentedFrame?: { count: number; mediaTime: number }
    noteOpening?: PresentedFrame | undefined
    videoPresentationHold?: PresentationHoldState
  }
}

/** Lets a test delay the compositor's report of a chosen picture past the seeked event. */
async function installPresentationHold(page: Page): Promise<void> {
  await page.evaluate((tolerance) => {
    const video = document.querySelector("video")
    if (video === null) throw new Error("missing video element")
    const original = video.requestVideoFrameCallback.bind(video)
    const hold: PresentationHoldState = { target: null, held: [] }
    window.videoPresentationHold = hold
    video.requestVideoFrameCallback = (callback) =>
      original((now, metadata) => {
        if (
          hold.target !== null &&
          Math.abs(metadata.mediaTime - hold.target) < tolerance
        ) {
          hold.held.push(() => {
            callback(now, metadata)
          })
          window.dispatchEvent(new Event("frame-presented"))
          return
        }
        callback(now, metadata)
      })
  }, suite.frameToleranceSeconds)
}

async function holdPresentationAt(page: Page, mediaTime: number): Promise<void> {
  await page.evaluate((target) => {
    const hold = window.videoPresentationHold
    if (hold === undefined) throw new Error("missing presentation hold")
    hold.target = target
  }, mediaTime)
}

async function waitForHeldPresentation(page: Page): Promise<void> {
  await rendered(page, () => page.evaluate(() => window.videoPresentationHold?.held.length), Boolean)
}

async function releasePresentations(page: Page): Promise<void> {
  await page.evaluate(() => {
    const hold = window.videoPresentationHold
    if (hold === undefined) throw new Error("missing presentation hold")
    hold.target = null
    for (const run of hold.held.splice(0)) run()
  })
}

/** Records which presented frame was on screen when the video note field first appeared. */
async function trackNoteOpening(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = window
    state.noteOpening = undefined
    const hasNote = () =>
      Array.from(document.querySelectorAll("textarea")).some((field) =>
        (field.closest("form")?.textContent ?? "").includes(
          "Mit látsz ennél a pillanatnál?"
        )
      )
    const record = () => {
      const presented = state.presentedFrame
      state.noteOpening =
        presented === undefined
          ? { count: -1, mediaTime: Number.NaN }
          : { count: presented.count, mediaTime: presented.mediaTime }
    }
    if (hasNote()) {
      record()
      return
    }
    const observer = new MutationObserver(() => {
      if (!hasNote()) return
      observer.disconnect()
      record()
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
}

async function noteOpening(page: Page): Promise<PresentedFrameRecord> {
  return page.evaluate(() => {
    const state = window
    if (state.noteOpening === undefined) {
      throw new Error("the note field did not open")
    }
    return state.noteOpening
  })
}

interface PresentedFrameRecord {
  readonly count: number
  readonly mediaTime: number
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
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: shared.scenarios.interactionSteps })
  await page.mouse.move(to.x, to.y, { steps: shared.scenarios.interactionSteps })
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
  browser,
  page,
}) => {
  console.log(
    "video-marks environment",
    JSON.stringify({
      platform: `${process.platform}/${process.arch}`,
      chrome: browser.version(),
      image: process.env.REVIEW_DESK_BROWSER_IMAGE,
    })
  )
  await page.setViewportSize({
    width: golden.viewport.width,
    height: golden.viewport.height,
  })
  await openVideo(page)

  expect(
    await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }))
  ).toEqual({ width: golden.viewport.width, height: golden.viewport.height })
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(
    golden.viewport.deviceScaleFactor
  )
  expect(
    await page.getByTestId("review-marks").getAttribute("data-review-id")
  ).toBe(golden.reviewId)

  const state = await videoState(page)
  await expect(page.locator("video")).toHaveJSProperty(
    "currentSrc",
    new URL(mediaRoutes.read.replace(":key", "recording.mp4"), baseUrl).href
  )
  expect(state.paused).toBe(true)
  expect(state.seeking).toBe(false)
  expect(state.currentTime).toBe(golden.pausedTime)
  expect(state.duration).toBe(8)
  expect(state.videoWidth).toBe(640)
  expect(state.videoHeight).toBe(400)

  await expect(currentTimeLabel(page)).toHaveText(
    `Aktuális idő: ${golden.formattedTime}`
  )
  for (const label of golden.frameButtons) {
    await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible()
  }
  await expect(
    page.getByRole("button", { name: golden.markButton, exact: true })
  ).toBeVisible()

  // The review panel stands beside the video, as in the plan picture.
  for (const tab of ["Döntés", "Megjegyzések (1)", "Körök (1)", "Adatok"]) {
    await expect(page.getByRole("tab", { name: tab })).toBeVisible()
  }
  await expect(
    page.getByText("Betöltéskor a helyőrző után ugrik a tartalom. Maradhat így?")
  ).toBeVisible()

  // The paused sample frame with the player timeline, against the committed reference.
  const player = page.locator('[data-slot="media-player"]')
  await expect(page.locator("html")).toHaveAttribute("data-theme", "eggproject")
  await expect(player).toHaveAttribute("data-mode", "dark")
  await player.hover()
  await rendered(page, () => page.evaluate(() => {
    const controls = document.querySelector(
      '[data-slot="media-player-controls"]'
    )
    return controls !== null && controls.hasAttribute("data-visible")
  }), Boolean)
  await expect(player.locator('[data-slot="media-player-controls"]')).toHaveCSS(
    "opacity",
    "1"
  )

  const track = timeline(page)
  await expect(track).toBeVisible()
  const trackMarkers = track.getByRole("button")
  await expect(trackMarkers).toHaveCount(golden.markers.length)

  const trackBox = await track.boundingBox()
  if (trackBox === null) throw new Error("missing track box")
  const lefts: number[] = []
  for (const [index, expected] of golden.markers.entries()) {
    const button = trackMarkers.nth(index)
    await expect(button).toHaveAttribute("aria-label", expected.trackLabel)
    const box = await button.boundingBox()
    if (box === null) throw new Error("missing track button box")
    const center = box.x + box.width / 2 - trackBox.x
    // Pixel tolerance: each label sits at its time's place on the timeline.
    expect(Math.abs(center - (trackBox.width * expected.time) / state.duration)).toBeLessThanOrEqual(suite.tickTolerancePx)
    lefts.push(center)

    const row = markList(page)
      .getByRole("listitem")
      .filter({ hasText: expected.note })
    await expect(row).toHaveCount(1)
    await expect(row).toContainText(`Agent`)
    await expect(row).toContainText(expected.formattedTime)
  }
  expect(lefts[0] ?? 1).toBeLessThan(lefts[1] ?? 0)

  // Chrome rounds the controls gradient and the timeline marker colors differently on Linux x64.
  const suffix = process.platform === "linux" && process.arch === "x64" ? "-linux-x64" : ""
  await expect(player).toHaveScreenshot(`video-player${suffix}.png`)
  await expect(track).toHaveScreenshot(`video-timeline${suffix}.png`)
})

test("jumps to 2.5s and 3s on agent marks and steps by the configured interval clamping at 0 and file length", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openVideo(page)
  await installPresentationHold(page)
  const presented = await trackPresentedFrames(page)
  expect(await page.evaluate(() => window.innerWidth)).toBe(shared.scenarios.desktopWidth)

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
  expect((await rendered(page, presented.latest, value =>
      Math.abs(value.mediaTime - 2.5) < 0.5 * 10 ** -suite.timeDigits)).mediaTime).toBeCloseTo(2.5, suite.timeDigits)
  expect((await videoState(page)).paused).toBe(true)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:02,5")
  await expect(firstRow).toHaveAttribute("aria-current", "true")

  await holdPresentationAt(page, 3)
  await secondRow.click()
  await waitForSeek(page, 3)
  await waitForHeldPresentation(page)
  expect((await presented.latest()).mediaTime).toBeCloseTo(2.5, suite.timeDigits)
  expect((await videoState(page)).paused).toBe(true)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:03,0")
  await expect(secondRow).toHaveAttribute("aria-current", "true")

  const capture = async () => {
    expect((await rendered(page, presented.latest, value =>
      Math.abs(value.mediaTime - 3) < 0.5 * 10 ** -suite.timeDigits)).mediaTime).toBeCloseTo(3, suite.timeDigits)
    expect((await presented.latest()).mediaTime).toBeCloseTo(3, suite.timeDigits)
    await page.screenshot({ path: join(evidenceFolder, "video-time.png") })
  }
  // Keep the 3 s report held until the capture has started checking for it.
  await Promise.all([capture(), releasePresentations(page)])

  const track = timeline(page)
  await track.getByRole("button", { name: "1. jelölés, 0:02,5" }).click()
  await waitForSeek(page, 2.5)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:02,5")

  await track.getByRole("button", { name: "2. jelölés, 0:03,0" }).click()
  await waitForSeek(page, 3)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:03,0")

  await nextFrameButton(page).click()
  await waitForSeek(page, 3 + buttonStep)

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
  expect((await videoState(page)).currentTime).toBeCloseTo(duration, suite.endDigits)
})

test("steps one frame back and forward on comma and period in Media Player while paused", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openVideo(page)

  // The player steps on its own clock, which a frame presentation updates. The loading
  // recording has 24 frames per second.
  const frameDuration = 1 / 24
  const frames = await trackPresentedFrames(page)
  const track = timeline(page)
  const thirdSecond = track.getByRole("button", { name: "2. jelölés, 0:03,0" })
  const playerPlay = page.locator('[data-slot="media-player-play"]')

  let before = await frames.latest()
  await thirdSecond.click()
  await waitForSeek(page, 3)
  before = await frames.waitForNext(before)
  expect(before.mediaTime).toBeCloseTo(3, suite.timeDigits)

  await playerPlay.focus()
  await expect(playerPlay).toBeFocused()

  await page.keyboard.press(web.clock.next)
  const forward = await frames.waitForNext(before)
  expect(forward.mediaTime).toBeCloseTo(before.mediaTime + frameDuration, suite.timeDigits)

  // Back on the settled moment, so the backward step starts from the same clean state.
  const beforeReset = await frames.latest()
  await thirdSecond.click()
  await waitForSeek(page, 3)
  const atThree = await frames.waitForNext(beforeReset)
  expect(atThree.mediaTime).toBeCloseTo(3, suite.timeDigits)
  await playerPlay.focus()

  // The backward step lands on the frame just before the one it stepped from.
  await page.keyboard.press(web.clock.previous)
  const backward = await frames.waitForNext(atThree)
  expect(backward.mediaTime).toBeCloseTo(atThree.mediaTime - frameDuration, suite.timeDigits)
  expect((await videoState(page)).paused).toBe(true)
})

async function observeSteps(page: Page) {
  return page.evaluateHandle(() => {
    const video = document.querySelector("video")
    if (!video) throw new Error("missing recording")
    const events: Array<Record<string, string | number | boolean>> = []
    let mediaTime = video.currentTime
    let seeked = false
    const keys: KeyboardEvent[] = []
    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    const snapshot = () => ({
      currentTime: video.currentTime,
      seeking: video.seeking,
      paused: video.paused,
      played: video.played.length,
    })
    for (const type of ["seeking", "seeked", "play", "playing"]) {
      video.addEventListener(type, () => {
        if (type === "seeked") seeked = true
        events.push({ type, ...snapshot() })
      }, options)
    }
    document.addEventListener("keydown", (event) => {
      keys.push(event)
      events.push({
        type: "keydown",
        key: event.key,
        ...snapshot(),
        get defaultPrevented() { return event.defaultPrevented },
      })
    }, { ...options, capture: true })
    const record: VideoFrameRequestCallback = (_, frame) => {
      mediaTime = frame.mediaTime
      window.dispatchEvent(new Event("frame-presented"))
      const { presentedFrames } = frame
      events.push({ type: "frame", ...snapshot(), mediaTime, presentedFrames })
      handle = video.requestVideoFrameCallback(record)
    }
    let handle = video.requestVideoFrameCallback(record)
    return {
      events, keys, snapshot,
      begin() {
        seeked = false
        return mediaTime
      },
      presented(previous: number) {
        return seeked && !video.seeking && mediaTime !== previous ? mediaTime : undefined
      },
      stop() {
        listeners.abort()
        video.cancelVideoFrameCallback(handle)
      },
    }
  })
}

for (const { key, direction } of [
  { key: web.clock.previous, direction: -1 },
  { key: web.clock.next, direction: 1 },
]) {
  test(`steps through individual and queued ${key} presses on a recording that has never played`, async ({
    page,
  }, testInfo) => {
    await openVideo(page)
    const observer = await observeSteps(page)
    const play = page.locator('[data-slot="media-player-play"]')
    const step = direction / 24 // The recording fixture contains 24 pictures per second.
    const check = async (count: number, expected: number, action: () => Promise<unknown>, queued = false) => {
      const previous = await observer.evaluate(state => state.begin())
      await action()
      const displayed = await rendered(page,
        () => observer.evaluate((state, before) => state.presented(before), previous),
        value => value !== undefined && (!queued || Math.abs(value - expected) < 0.5 * 10 ** -suite.timeDigits)
      )
      expect(displayed).toBeCloseTo(expected, suite.timeDigits)
      const state = await observer.evaluate(({ snapshot, keys }) => ({
        ...snapshot(), keys: keys.map(event => [event.key, event.defaultPrevented]),
      }))
      expect(state).toMatchObject({ paused: true, played: 0, seeking: false })
      expect(state.keys).toEqual(Array.from({ length: count }, () => [key, true]))
      return displayed
    }
    await withRelease(async () => {
      try {
        const mark = timeline(page).getByRole("button", { name: "2. jelölés, 0:03,0" })
        const start = await check(0, 3, () => mark.click())
        if (start === undefined) throw new Error("Missing mark frame")
        await play.focus()
        await expect(play).toBeFocused()
        let last = start
        for (let count = 1; count <= 4; count++) {
          const frame = await check(count, start + count * step, () => page.keyboard.press(key))
          if (frame === undefined) throw new Error("Missing stepped frame")
          last = frame
        }
        // Dispatch in a single task so no seek can finish between these presses.
        await check(8, last + 4 * step, () => play.evaluate((button, pressed) => {
          for (let i = 0; i < 4; i++) {
            button.dispatchEvent(new KeyboardEvent("keydown", { key: pressed, bubbles: true, cancelable: true }))
          }
        }, key), true)
      } catch (error) {
        if (!page.isClosed()) {
          const body = await observer.evaluate(({ events }) => JSON.stringify(events, null, 2))
          await testInfo.attach("frame-events.json", { body, contentType: "application/json" })
        }
        throw error
      }
    }, async () => {
      if (!page.isClosed()) {
        await withRelease(() => observer.evaluate(state => { state.stop() }), () => observer.dispose())
      }
    })
  })
}

test("shares one video upload and reads state only for the active StrictMode effect", async ({ page }) => {
  const uploads: string[] = []
  const reads: string[] = []
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith("/fixture/state/")) reads.push(path)
    if (request.method() === "POST" && path === reviewsRoutes.upload + "/") {
      uploads.push(request.url())
    }
  })
  await openVideo(page, "&marks=server")
  expect(uploads).toHaveLength(1)
  const id = await page.getByTestId("review-marks").getAttribute("data-review-id")
  if (!id) throw new Error("Missing uploaded review")
  const statePath = "/fixture/state/" + encodeURIComponent(id)
  expect(reads).toEqual([statePath])
  reads.length = 0
  await page.reload()
  await expect(page.getByTestId("review-marks")).toHaveAttribute("data-review-id", id)
  expect(reads).toEqual([statePath])
  expect(uploads).toHaveLength(1)
})

test("pauses on Jelölés ide, focuses note, keeps focus after drag, shows colour and shape controls, and closes on Esc returning focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openVideo(page, "&marks=server")
  const writes = trackMarkWrites(page)

  await page.locator('[data-slot="media-player-play"]').click()
  await rendered(page, () => page.evaluate(() => {
    const video = document.querySelector("video")
    return video !== null && !video.paused && video.currentTime > 0
  }), Boolean)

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

test("opens a focused note when playback pauses during play event delivery", async ({ page }) => {
  await openVideo(page, "&marks=server")
  await page.locator("video").evaluate((video: HTMLVideoElement) => {
    document.addEventListener("play", () => {
      video.pause()
      video.dataset.pausedDuringPlay = String(video.paused)
    }, { capture: true, once: true })
  })
  await page.locator('[data-slot="media-player-play"]').click()
  await expect(page.locator("video")).toHaveAttribute("data-paused-during-play", "true")
  await markHereButton(page).click()
  await expect(noteField(page)).toBeFocused()
  expect((await videoState(page)).paused).toBe(true)
})

test("opens a focused note on a picture paused before marking", async ({ page }) => {
  await openVideo(page, "&marks=server")
  await page.locator('[data-slot="media-player-play"]').click()
  await rendered(page, () => videoState(page), state => !state.paused && state.currentTime > 0)
  await page.locator("video").evaluate((video: HTMLVideoElement) => {
    video.pause()
  })
  expect((await videoState(page)).paused).toBe(true)
  await markHereButton(page).click()
  await expect(noteField(page)).toBeFocused()
  expect((await videoState(page)).paused).toBe(true)
})

test("keeps the draft's own time when stepping or selecting a marker while the draft is open", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openVideo(page, "&marks=server")

  await timeline(page)
    .getByRole("button", { name: "2. jelölés, 0:03,0" })
    .click()
  await waitForSeek(page, 3)
  await markHereButton(page).click()
  const note = noteField(page)
  await expect(note).toBeFocused()

  await nextFrameButton(page).click()
  await waitForSeek(page, 3 + buttonStep)
  const tenths = Math.floor((3 + buttonStep) * 10)
  await expect(currentTimeLabel(page)).toHaveText(
    `Aktuális idő: 0:0${String(Math.floor(tenths / 10))},${String(tenths % 10)}`
  )

  await timeline(page)
    .getByRole("button", { name: "1. jelölés, 0:02,5" })
    .click()
  await waitForSeek(page, 2.5)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:02,5")
  await expect(note).toBeVisible()

  const noteText = "A piszkozat azon a pillanaton marad, amelyiknél nyílt."
  await note.fill(noteText)
  await commitMark(page, saveButton(page))
  await expect(note).toHaveCount(0)

  const state = await storedState(page)
  const saved = state.markers.find((mark) => mark.note === noteText)
  if (saved === undefined) throw new Error("missing saved draft mark")
  expect(saved.time).toBe(3)
})

test("a save that outlives its draft leaves the reopened draft open and stores exactly one mark", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  const writes = await holdMarkWrites(page)
  await openVideo(page, "&marks=server")

  await markHereButton(page).click()
  const firstNote = noteField(page)
  await firstNote.fill("Lassú mentés, közben eldobom.")
  await saveButton(page).click()
  await expect(saveButton(page)).toBeDisabled()
  await expect(cancelButton(page)).toBeEnabled()

  await cancelButton(page).click()
  await expect(firstNote).toHaveCount(0)
  await expect(markHereButton(page)).toBeFocused()

  await markHereButton(page).click()
  const secondNote = noteField(page)
  await expect(secondNote).toBeFocused()
  const keptNote = "Második piszkozat, ez megmarad."
  await secondNote.fill(keptNote)

  await writes.release()
  const savedRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: "Lassú mentés, közben eldobom." })
  await expect(savedRow).toHaveCount(1)
  await expect(secondNote).toBeFocused()
  await expect(secondNote).toHaveValue(keptNote)

  await page.keyboard.press("Escape")
  await expect(secondNote).toHaveCount(0)

  const state = await storedState(page)
  const saved = state.markers.filter(
    (mark) => mark.note === "Lassú mentés, közben eldobom."
  )
  expect(saved).toHaveLength(1)
  expect(saved[0]?.author).toBe("user")
})

test("keeps one row and one frame when a refresh brings the saved mark before its save answer arrives", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  const pending = await holdMarkPostResponse(page)
  await openVideo(page, "&marks=server")

  await timeline(page)
    .getByRole("button", { name: "2. jelölés, 0:03,0" })
    .click()
  await waitForSeek(page, 3)
  await markHereButton(page).click()
  const note = noteField(page)
  await expect(note).toBeFocused()
  await dragOnVideo(page, 0.2, 0.3, 0.55, 0.7)
  await expect(note).toBeFocused()
  const noteText = "A mentés válasza előtt frissített jelölés."
  await note.fill(noteText)
  await saveButton(page).click()
  expect(await pending.pending()).toBe(1)

  const draft = page.locator("[data-mark-draft]")
  await expect(draft).toBeVisible()
  const draftBox = await draft.boundingBox()
  if (draftBox === null) throw new Error("missing draft frame box")
  await expect(note).toBeDisabled()
  for (const label of [
    "Téglalap",
    "Kör",
    "Piros",
    "Kék",
    "Zöld",
    "Sárga",
    "Lila",
  ]) {
    await expect(
      page.getByRole("button", { name: label, exact: true })
    ).toBeDisabled()
  }
  await expect(saveButton(page)).toBeDisabled()
  await expect(cancelButton(page)).toBeEnabled()
  await expect(markHereButton(page)).toBeDisabled()
  await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll("button")).find(
      (item) => item.getAttribute("aria-label") === "Kör"
    )
    if (!(button instanceof HTMLButtonElement)) {
      throw new Error("missing shape button")
    }
    button.click()
  })
  await expectActiveOnly(page, "A jelölés alakja", "Téglalap")
  await dragOnVideo(page, 0.62, 0.12, 0.88, 0.45)
  expect(await draft.boundingBox()).toEqual(draftBox)
  await expect(note).toHaveValue(noteText)

  const savedRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: noteText })
  await refreshFixture(page)
  await expect(savedRow).toHaveCount(1)
  await expect(visibleFrames(page)).toHaveCount(1)

  await pending.release()
  await expect(note).toHaveCount(0)
  await expect(markHereButton(page)).toBeEnabled()
  await expect(savedRow).toHaveCount(1)
  await expect(visibleFrames(page)).toHaveCount(1)

  const state = await storedState(page)
  expect(state.markers.filter((mark) => mark.note === noteText)).toHaveLength(1)
})

test("keeps a deleted mark gone when its late save answer arrives", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  const pending = await holdMarkPostResponse(page)
  await openVideo(page, "&marks=server")

  await timeline(page)
    .getByRole("button", { name: "2. jelölés, 0:03,0" })
    .click()
  await waitForSeek(page, 3)
  await markHereButton(page).click()
  const note = noteField(page)
  await expect(note).toBeFocused()
  await dragOnVideo(page, 0.2, 0.3, 0.55, 0.7)
  await expect(note).toBeFocused()
  const noteText = "A válasz előtt törölt jelölés."
  await note.fill(noteText)
  await saveButton(page).click()
  expect(await pending.pending()).toBe(1)

  const savedRow = markList(page)
    .getByRole("listitem")
    .filter({ hasText: noteText })
  await refreshFixture(page)
  await expect(savedRow).toHaveCount(1)
  await expect(visibleFrames(page)).toHaveCount(1)

  const savedNumber = await savedRow
    .locator('[data-testid="video-mark-row"]')
    .getAttribute("data-mark-number")
  if (savedNumber === null) throw new Error("missing saved mark number")
  await savedRow
    .getByRole("button", { name: `${savedNumber}. jelölés törlése` })
    .click()
  await expect(savedRow).toHaveCount(0)
  await expect(visibleFrames(page)).toHaveCount(0)
  const afterDelete = await storedState(page)
  expect(afterDelete.markers.filter((mark) => mark.note === noteText)).toHaveLength(
    0
  )

  await pending.release()
  await expect(note).toHaveCount(0)
  await expect(savedRow).toHaveCount(0)
  await expect(visibleFrames(page)).toHaveCount(0)
  const afterRelease = await storedState(page)
  expect(
    afterRelease.markers.filter((mark) => mark.note === noteText)
  ).toHaveLength(0)
})

test("retains a saved video mark through a pre-save refresh until a refresh carries it", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openVideo(page, "&marks=server")
  await timeline(page).getByRole("button", { name: "2. jelölés, 0:03,0" }).click()
  await waitForSeek(page, 3)
  await markHereButton(page).click()
  await dragOnVideo(page, 0.2, 0.3, 0.55, 0.7)
  const note = "A frissítés olvasása után mentett jelölés."
  await noteField(page).fill(note)
  const fixture = page.getByTestId("review-marks")
  const reviewId = await fixture.getAttribute("data-review-id")
  if (reviewId === null) throw new Error("missing fixture review id")
  const read = Promise.withResolvers<undefined>()
  const release = Promise.withResolvers<undefined>()
  await page.route(`${baseUrl}/fixture/state/${encodeURIComponent(reviewId)}`, async (route) => {
    const response = await route.fetch()
    read.resolve(undefined)
    await release.promise
    await route.fulfill({ response })
  }, { times: 1 })

  const row = markList(page).getByRole("listitem").filter({ hasText: note })
  const frames = visibleFrames(page)
  try {
    await refreshFixture(page)
    await read.promise
    await commitMark(page, saveButton(page))
    await expect(noteField(page)).toHaveCount(0)
    await expect(row).toHaveCount(1)
    await expect(frames).toHaveCount(1)
  } finally {
    release.resolve(undefined)
  }
  await expect(fixture).toHaveAttribute("data-refresh-count", "1")
  await expect(row).toHaveCount(1)
  await expect(frames).toHaveCount(1)

  await refreshFixture(page)
  await expect(fixture).toHaveAttribute("data-refresh-count", "2")
  await expect(row).toHaveCount(1)
  await expect(frames).toHaveCount(1)
  const saved = (await storedState(page)).markers.find((marker) => marker.note === note)
  if (saved === undefined) throw new Error("missing the saved mark")
  const deletion = await page.request.delete(
    baseUrl + reviewsRoutes.marker.replace(":reviewId", encodeURIComponent(reviewId)).replace(":markerId", encodeURIComponent(saved.id)),
    { headers: { "content-type": "application/json" } }
  )
  expect(deletion.ok()).toBe(true)
  await refreshFixture(page)
  await expect(fixture).toHaveAttribute("data-refresh-count", "3")
  await expect(row).toHaveCount(0)
  await expect(frames).toHaveCount(0)
})

test("shows the refused save in a red toast with the translated reason, keeps the frame and note, and saves on the next press", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openVideo(page, "&marks=server")

  await timeline(page)
    .getByRole("button", { name: "2. jelölés, 0:03,0" })
    .click()
  await waitForSeek(page, 3)

  const before = await storedState(page)
  await markHereButton(page).click()
  const note = noteField(page)
  await expect(note).toBeFocused()
  await dragOnVideo(page, 0.2, 0.3, 0.55, 0.7)
  await expect(note).toBeFocused()
  const draft = page.locator("[data-mark-draft]")
  await expect(draft).toBeVisible()
  const draftBox = await draft.boundingBox()
  if (draftBox === null) throw new Error("missing draft frame box")
  const noteText = "Elutasított mentés után újra mentett jelölés."
  await note.fill(noteText)

  await refuseNextMarkSave(page, "status")
  const [refusal] = await Promise.all([
    page.waitForResponse("**" + reviewsRoutes.saveMark.replace(":reviewId", "*")),
    saveButton(page).click(),
  ])
  expect(refusal.status()).toBe(409)
  expect(await refusal.json()).toStrictEqual({ _tag: "Refused", reason: "status" })

  const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(errorToast).toBeVisible()
  await expect(errorToast).toContainText("A jelölés mentése nem sikerült")
  await expect(errorToast.locator('[data-slot="toast-description"]')).toHaveText(
    "A tétel jelenlegi állapotában ez a művelet nem végezhető el."
  )
  await expect(
    errorToast.locator('[data-slot="toast-icon"] svg.text-destructive')
  ).toHaveCount(1)
  await expect(draft).toBeVisible()
  expect(await draft.boundingBox()).toEqual(draftBox)
  await expect(note).toHaveValue(noteText)
  await expect(saveButton(page)).toBeEnabled()
  expect(await storedState(page)).toEqual(before)

  await commitMark(page, saveButton(page))
  await expect(note).toHaveCount(0)
  await expect(draft).toHaveCount(0)
  await expect(
    markList(page).getByRole("listitem").filter({ hasText: noteText })
  ).toHaveCount(1)

  const after = await storedState(page)
  expect(after.markers).toHaveLength(before.markers.length + 1)
  const saved = after.markers.find((mark) => mark.note === noteText)
  if (saved === undefined) throw new Error("missing retried video mark")
  expect(saved.author).toBe("user")
  expect(saved.time).toBe(3)
  expect(saved.color).toBe("blue")
  expect(saved.shape).toBe("rect")
  expect(saved.x).toBeCloseTo(0.2, shared.scenarios.coordinateDigits)
  expect(saved.y).toBeCloseTo(0.3, shared.scenarios.coordinateDigits)
  expect(saved.w).toBeCloseTo(0.35, shared.scenarios.coordinateDigits)
  expect(saved.h).toBeCloseTo(0.4, shared.scenarios.coordinateDigits)
})

test("draws no frame and highlights no row until the browser knows the recording's length", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  const media = await holdVideoRequests(page)
  await openWorkspace(page, "&marks=server&zero=1")

  await expect(visibleFrames(page)).toHaveCount(0)
  await expect(markList(page).getByRole("listitem")).toHaveCount(3)
  await expect(markList(page).locator('[aria-current="true"]')).toHaveCount(0)
  await expect(timeline(page).getByRole("button")).toHaveCount(0)
  await expect(markHereButton(page)).toBeEnabled()

  await media.release()
  await waitForRecording(page)

  await expect(visibleFrames(page)).toHaveCount(1)
  await expect(visibleFrames(page).first()).toContainClass("outline-mark-red")
  await expect(visibleFrames(page).first()).not.toContainClass("rounded-[50%]")

  await timeline(page)
    .getByRole("button", { name: "1. jelölés, 0:02,5" })
    .click()
  await waitForSeek(page, 2.5)
  await expect(visibleFrames(page)).toHaveCount(0)
})

test("keeps the shown picture's time during a pending seek and opens the editor on the target picture after release", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  const media = await holdMedia(page, suite.prefixBytes)
  await openWorkspace(page, "&marks=server&zero=1")
  await waitForMetadata(page)
  await rendered(page, () => page.evaluate(() => {
    const video = document.querySelector("video")
    return video !== null && video.readyState >= 2
  }), Boolean)
  await expect(visibleFrames(page)).toHaveCount(1)
  const frames = await trackPresentedFrames(page)
  const beforeSeek = await frames.latest()
  await trackNoteOpening(page)

  await timeline(page)
    .getByRole("button", { name: "2. jelölés, 0:03,0" })
    .click()
  await rendered(page, () => page.evaluate(() => {
    const video = document.querySelector("video")
    return video !== null && video.seeking
  }), Boolean)
  // A playback update queued before the seek publishes the target time while the old picture is still shown.
  await page.evaluate(() => {
    const video = document.querySelector("video")
    video?.dispatchEvent(new Event("timeupdate", { bubbles: true }))
  })
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:00,0")
  await expect(visibleFrames(page)).toHaveCount(1)

  await markHereButton(page).click()
  await expect(noteField(page)).toHaveCount(0)

  await media.release()
  const note = noteField(page)
  await expect(note).toBeVisible()
  await expect(note).toBeFocused()
  await expect(
    page.getByText(
      "Jelölés ideje: 0:03,0. A megállított képre keretet is húzhatsz.",
      { exact: true }
    )
  ).toBeVisible()
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:03,0")

  const state = await videoState(page)
  expect(state.readyState).toBeGreaterThanOrEqual(2)
  expect(state.currentTime).toBeCloseTo(3, suite.timeDigits)
  expect(state.paused).toBe(true)
  // The editor opened only once the target picture was presented.
  const opened = await noteOpening(page)
  expect(opened.count).toBeGreaterThan(beforeSeek.count)
  expect(opened.mediaTime).toBeCloseTo(3, suite.timeDigits)
})

test("does not open the editor on a moving picture when playback resumes during a held seek", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  const media = await holdMedia(page, suite.prefixBytes)
  await openWorkspace(page, "&marks=server&zero=1")
  await waitForMetadata(page)
  await rendered(page, () => page.evaluate(() => {
    const video = document.querySelector("video")
    return video !== null && video.readyState >= 2
  }), Boolean)

  await timeline(page)
    .getByRole("button", { name: "2. jelölés, 0:03,0" })
    .click()
  await rendered(page, () => page.evaluate(() => {
    const video = document.querySelector("video")
    return video !== null && video.seeking
  }), Boolean)
  await markHereButton(page).click()
  await expect(noteField(page)).toHaveCount(0)
  await page.locator('[data-slot="media-player-play"]').click()
  expect((await rendered(page, () => videoState(page), state => !state.paused)).paused).toBe(false)

  await media.release()
  expect((await rendered(page, () => videoState(page), state => state.currentTime > suite.resumedSeconds)).currentTime)
    .toBeGreaterThan(suite.resumedSeconds)
  await expect(noteField(page)).toHaveCount(0)
  expect((await videoState(page)).paused).toBe(false)
})

test("does not open the editor on the adjacent cached frame shown before the target picture arrives after seeked", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openVideo(page, "&marks=server")
  const frames = await trackPresentedFrames(page)
  await installPresentationHold(page)
  const track = timeline(page)
  const thirdSecond = track.getByRole("button", { name: "2. jelölés, 0:03,0" })

  // Play a few frames at 3 s so the player learns the 24 fps interval, then pause.
  let before = await frames.latest()
  await thirdSecond.click()
  await waitForSeek(page, 3)
  const atThree = await frames.waitForNext(before)
  expect(atThree.mediaTime).toBeCloseTo(3, suite.timeDigits)
  await page.locator('[data-slot="media-player-play"]').click()
  await rendered(page, () => page.evaluate((threshold) => {
    const video = document.querySelector("video")
    return video !== null && !video.paused && video.currentTime > threshold
  }, suite.pauseSeconds), Boolean)
  await page.evaluate(() => {
    const video = document.querySelector("video")
    if (!video) throw new Error("missing video element")
    video.pause()
  })
  await rendered(page, () => page.evaluate(() => {
    const video = document.querySelector("video")
    return video !== null && video.paused
  }), Boolean)
  const played = await frames.latest()
  expect(played.mediaTime).toBeGreaterThan(suite.playedSeconds)

  // Stand on the frame just before 3 s, whose cached picture the old tolerance accepted for a seek to 3 s.
  const adjacentTime = 71 / 24
  before = await frames.latest()
  await page.evaluate((time) => {
    const video = document.querySelector("video")
    if (!video) throw new Error("missing video element")
    video.currentTime = time
  }, adjacentTime)
  await waitForSeek(page, adjacentTime)
  const adjacent = await frames.waitForNext(before)
  expect(adjacent.mediaTime).toBeCloseTo(adjacentTime, suite.timeDigits)

  // Hold the target picture's report past seeked, then ask for a mark on the settled target time.
  await holdPresentationAt(page, 3)
  await trackNoteOpening(page)
  await thirdSecond.click()
  await waitForSeek(page, 3)
  await waitForHeldPresentation(page)
  const note = noteField(page)
  await markHereButton(page).click()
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
  await expect(note).toHaveCount(0)

  await releasePresentations(page)
  await expect(note).toBeVisible()
  await expect(note).toBeFocused()
  const opened = await noteOpening(page)
  expect(opened.mediaTime).toBeCloseTo(3, suite.timeDigits)
})

async function commitMark(page: Page, action: Locator, change?: {
  method: "PATCH" | "DELETE"
  marker: StoredMark
}) {
  const review = await page.getByTestId("review-marks").getAttribute("data-review-id")
  if (!review) throw new Error("Missing review for mark write")
  const path = change
    ? reviewsRoutes.marker.replace(":markerId", encodeURIComponent(change.marker.id))
    : reviewsRoutes.saveMark
  const url = baseUrl + path.replace(":reviewId", encodeURIComponent(review))
  const [response] = await Promise.all([
    page.waitForResponse((result) =>
      result.url() === url && result.request().method() === (change?.method ?? "POST")),
    action.click(),
  ])
  expect(response.status()).toBe(200)
  expect(await response.finished()).toBeNull()
}

test("saves red rectangle at 3s, hides frame two frames later, edits to green ellipse leaving one row and one frame, and saves circle and frameless marks through the same path", async ({ page }) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openVideo(page, "&marks=server")
  expect(await page.evaluate(() => window.innerWidth)).toBe(shared.scenarios.desktopWidth)
  const initial = await storedState(page)
  const pictures = await trackPresentedFrames(page)
  const frames = visibleFrames(page)
  const stage = page.locator("[data-video-stage]")
  const note = noteField(page)
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  const row = (text: string) => markList(page).getByRole("listitem").filter({ hasText: text })
  const three = "2. jelölés, 0:03,0"
  async function save(text: string) {
    await note.fill(text)
    await commitMark(page, saveButton(page))
    await expect(note).toHaveCount(0)
    const matches = (await storedState(page)).markers.filter((mark) => mark.note === text)
    const [saved] = matches
    if (!saved) throw new Error("Missing saved mark " + text)
    expect(matches).toEqual([saved])
    expect(saved.author).toBe("user")
    expect(saved.note).toBe(text)
    return saved
  }
  async function frame(style: string) {
    await expect(frames).toHaveCount(1)
    await expect(frames.first()).toBeVisible()
    await expect(frames.first()).toContainClass(style)
  }
  async function capture(name: string) {
    await stage.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(evidenceFolder, name) })
  }
  async function edit(mark: StoredMark) {
    await row(mark.note).getByRole("button", { name: `${String(mark.n)}. jelölés szerkesztése` }).click()
    const editor = page.getByRole("textbox", { name: `A ${String(mark.n)}. jelölés szövege` })
    await expect(editor).toBeFocused()
    return editor
  }

  const before = await pictures.latest()
  await timeline(page).getByRole("button", { name: three }).click()
  await waitForSeek(page, 3)
  const target = await pictures.waitForNext(before)
  expect(target.mediaTime).toBeCloseTo(3, suite.timeDigits)
  await markHereButton(page).click()
  await expect(note).toBeFocused()
  await button("Piros").click()
  await button("Téglalap").click()
  await expectActiveOnly(page, "A jelölés színe", "Piros")
  await expectActiveOnly(page, "A jelölés alakja", "Téglalap")
  await dragOnVideo(page, 0.2, 0.3, 0.55, 0.7)
  await expect(note).toBeFocused()
  const red = await save("Piros téglalap a harmadik másodpercnél.")
  expect(red).toMatchObject({ time: 3, color: "red", shape: "rect" })
  expect(red.x).toBeCloseTo(0.2)
  expect(red.y).toBeCloseTo(0.3)
  expect(red.w).toBeCloseTo(0.35)
  expect(red.h).toBeCloseTo(0.4)
  await frame("outline-mark-red")
  await expect(frames.first()).not.toContainClass("rounded-[50%]")
  await capture("video-framed.png")

  const previous = await pictures.latest()
  const later = target.mediaTime + 2.5 / 24
  await page.locator("video").evaluate((video: HTMLVideoElement, time) => { video.currentTime = time }, later)
  await waitForSeek(page, later)
  expect((await pictures.waitForNext(previous)).mediaTime).toBeCloseTo(target.mediaTime + 2 / 24, suite.timeDigits)
  await expect(frames).toHaveCount(0)
  const rectangle = row(red.note)
  await expect(rectangle).toHaveCount(1)
  await expect(rectangle).toContainText("Te")
  await expect(rectangle).toContainText("0:03,0")
  await expect(rectangle).toContainText("kerettel")
  await capture("video-later.png")
  for (const text of [
    "A három szürke kocka nem követi a kártyák alakját.",
    "Itt ugrik a tartalom: a kártya magasabb lesz, mint a helyőrző.",
  ]) {
    await expect(row(text)).toHaveCount(1)
    await expect(row(text).getByRole("button", { name: /szerkesztése|törlése/ })).toHaveCount(0)
  }

  const editor = await edit(red)
  await expectActiveOnly(page, "A jelölés színe", "Piros")
  await expectActiveOnly(page, "A jelölés alakja", "Téglalap")
  await button("Zöld").click()
  await button("Kör").click()
  await commitMark(page, saveButton(page), { method: "PATCH", marker: red })
  await expect(editor).toHaveCount(0)
  const green = { ...red, color: "green", shape: "ellipse" }
  expect((await storedState(page)).markers.filter((mark) => mark.id === red.id)).toEqual([green])
  await timeline(page).getByRole("button", { name: three }).click()
  await waitForSeek(page, 3)
  await expect(rectangle).toHaveCount(1)
  await frame("outline-mark-green rounded-[50%]")

  await timeline(page).getByRole("button", { name: "1. jelölés, 0:02,5" }).click()
  await waitForSeek(page, 2.5)
  await markHereButton(page).click()
  const moment = await save("Keret nélküli időpont-jelölés 2,5 másodpercnél.")
  expect(moment).toMatchObject({ time: 2.5, x: 0, y: 0, w: 0, h: 0 })
  expect(moment.color).toBeUndefined()
  expect(moment.shape).toBeUndefined()
  await expect(frames).toHaveCount(0)
  const unframed = row(moment.note)
  await expect(unframed).toHaveCount(1)
  await expect(unframed).toContainText("Te")
  await expect(unframed).toContainText("0:02,5")
  await expect(unframed).not.toContainText("kerettel")
  await edit(moment)
  await expect(page.locator('[aria-label="A jelölés színe"]')).toHaveCount(0)
  await expect(page.locator('[aria-label="A jelölés alakja"]')).toHaveCount(0)
  await cancelButton(page).click()

  const stepped = 2.5 + buttonStep
  await nextFrameButton(page).click()
  await waitForSeek(page, stepped)
  await markHereButton(page).click()
  await button("Kör").click()
  await expectActiveOnly(page, "A jelölés alakja", "Kör")
  await dragOnVideo(page, 0.25, 0.35, 0.6, 0.75)
  const circle = await save("Kék kör az egy kockával lépett pillanatnál.")
  await frame("outline-mark-blue rounded-[50%]")
  expect(circle).toMatchObject({ color: "blue", shape: "ellipse" })
  expect(circle.time).toBeCloseTo(stepped, suite.savedTimeDigits)
  expect(circle.x).toBeCloseTo(0.25)
  expect(circle.y).toBeCloseTo(0.35)
  expect(circle.w).toBeCloseTo(0.35)
  expect(circle.h).toBeCloseTo(0.4)

  await commitMark(page, unframed.getByRole("button", {
    name: `${String(moment.n)}. jelölés törlése`,
  }), { method: "DELETE", marker: moment })
  await expect(unframed).toHaveCount(0)
  const remaining = (await storedState(page)).markers
  expect(remaining.some((mark) => mark.note === moment.note)).toBe(false)
  const expected = [...initial.markers, green, circle]
  expect(remaining).toHaveLength(expected.length)
  expect(remaining).toEqual(expect.arrayContaining(expected))
})

test("closed item keeps its marks, seeks on them and refuses new ones", async ({
  page,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await openVideo(page, "&marks=server&closed=1")

  await expect(markHereButton(page)).toBeDisabled()
  await expect(
    page.getByRole("alert").filter({ hasText: "Eldöntve" })
  ).toBeVisible()

  const list = markList(page)
  await expect(list.getByRole("listitem")).toHaveCount(2)
  await expect(
    list.getByRole("button", { name: /szerkesztése|törlése/ })
  ).toHaveCount(0)

  const track = timeline(page)
  await expect(track.getByRole("button")).toHaveCount(2)
  await track.getByRole("button", { name: "2. jelölés, 0:03,0" }).click()
  await waitForSeek(page, 3)
  await expect(currentTimeLabel(page)).toHaveText("Aktuális idő: 0:03,0")

  const secondRow = list
    .getByRole("listitem")
    .filter({
      hasText: "Itt ugrik a tartalom: a kártya magasabb lesz, mint a helyőrző.",
    })
    .getByRole("button")
  await expect(secondRow).toHaveAttribute("aria-current", "true")
})
