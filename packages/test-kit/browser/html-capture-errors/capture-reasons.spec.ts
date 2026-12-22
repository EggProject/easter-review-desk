import { rendered } from "../../src/browser/rendered.ts"
import { config as defaults } from "../../src/config.ts"
import { config } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type ElementHandle, type Locator, type Page } from "@playwright/test"
import { previewBytes } from "../html-mark-capture/pictures.ts"
import { traceCapture, traceClicks, traceQuota, waitForNextClick } from "./capture-trace.ts"
import { activateOtherTabDuringCapture, askChromeToCaptureMissingWindow, changeCaptureAddress, controlCaptureQuota } from "./chrome-faults.ts"
import { beginReview } from "./failure-fixture.ts"
import { savedMarkers, test, viewport } from "./fixture.ts"
import { holdCaptureReply, releaseCaptureReply, waitForHeldCapture } from "./held-capture.ts"


const browserFailure = "A böngésző nem adott képet."
const unusableImage = "A képet nem sikerült feldolgozni."
const evidence = new URL(config.reasonsDirectory, import.meta.url)

async function screenshot(page: Page, name: string) {
  expect(await page.evaluate(() => innerWidth)).toBe(viewport.width)
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL(name, evidence)), scale: defaults.rendering.cssScale, animations: defaults.rendering.animations })
}

async function clickFrameButton(
  page: Page,
  button: ElementHandle<HTMLElement | SVGElement>,
  iframe: ElementHandle<HTMLElement | SVGElement>,
  captureFields: Locator,
  target: { x: number; y: number; previousCapture?: number },
) {
  await captureFields.evaluateAll((fields, { previousCapture: previous }) => {
    if (previous !== undefined) window.sampleCaptureFields(fields, previous)
  }, target)
  await iframe.scrollIntoViewIfNeeded()
  // Chrome can acknowledge hover before the child frame receives the move.
  const position = await button.evaluate((element, { x, y, tolerance }) => {
    const bounds = element.getBoundingClientRect()
    window.captureMove = new Promise<boolean>(resolve => {
      window.observeMove = event => {
        if (event.timeStamp <= (window.captureClickTimes.at(-1) ?? 0) ||
          Math.abs(event.clientX - x) >= tolerance || Math.abs(event.clientY - y) >= tolerance) return
        delete window.observeMove
        resolve(event.target instanceof Element && element.contains(event.target))
      }
    })
    return { x: x - bounds.left - element.clientLeft, y: y - bounds.top - element.clientTop }
  }, { ...target, tolerance: config.pointerTolerancePx })
  await button.hover({ position })
  expect(await button.evaluate(() => window.captureMove)).toBe(true)
  expect(await button.evaluate(element => element.matches(":hover"))).toBe(true)
  await page.mouse.down()
  await page.mouse.up()
}

test("times out after 3000 ms, drops the late picture, and crops a new picture with saved overlays", async ({ chromePage: page, desk }) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") })
  const review = await beginReview(page, desk)
  await traceCapture(page)
  await holdCaptureReply(page)
  await page.clock.pauseAt(new Date("2026-01-01T00:05:00Z"))
  await review.row.click()
  // The mark engine posts the draft on the second animation frame.
  await page.clock.runFor(32)
  await waitForHeldCapture(page)
  expect(await page.evaluate(() => window.releaseHeldCapture !== undefined)).toBe(true)
  await page.clock.runFor(2999)
  expect(await page.evaluate(() => window.captureFailureTime)).toBeUndefined()
  await expect(page.locator('[data-slot="toast-description"]')).toHaveCount(0)
  await expect(review.note).toBeDisabled()
  await expect(review.root.locator("desk-marks-layer")).toHaveCSS("opacity", "0")
  await page.clock.runFor(1)
  // The capture deadline removes the draft. Sonner schedules its own render afterwards.
  await expect(review.form).toHaveCount(0)
  await expect(review.root.locator("desk-marks-layer")).toHaveCSS("opacity", "1")
  await page.clock.resume()
  await review.expectFailure("A bővítmény nem válaszolt időben.")
  await releaseCaptureReply(page)
  await expect(review.form).toHaveCount(0)
  await review.expectOverlays()
  await review.expectUnchanged()
  await review.row.click()
  await expect(review.picture).toBeVisible()
  await review.picture.evaluate((element: HTMLImageElement) => element.decode())
  expect(await review.picture.evaluate((element) =>
    element instanceof HTMLImageElement && element.naturalWidth > 0)).toBe(true)
  await expect(review.note).toHaveValue("")
  await review.expectOverlays()
  await review.expectUnchanged()
})

test("writes nothing for a refused capture and saves the next row with its picture without reloading", async ({ chromePage: page, desk }) => {
  const review = await beginReview(page, desk)
  await traceCapture(page)
  await changeCaptureAddress(page, desk.htmlOrigin)
  await review.row.click()
  await review.expectFailure("A bővítmény ezt a címet nem szolgálja ki.")
  expect(await page.evaluate(() => window.captureReplies)).toEqual([
    expect.objectContaining({ kind: "refused" }),
  ])

  await changeCaptureAddress(page, desk.origin)
  await review.root.locator("#row-apron").click()
  const preview = await previewBytes(review.picture)
  const note = "Ellenőrizd a kötény árát"
  await review.note.fill(note)
  await review.form.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(review.form).toHaveCount(0)

  const { requests, replies } = await page.evaluate(() => ({
    requests: window.captureRequests, replies: window.captureReplies,
  }))
  expect(requests).toHaveLength(2)
  expect(replies).toEqual([
    expect.objectContaining({ id: requests[0]?.id, kind: "refused" }),
    expect.objectContaining({ id: requests[1]?.id, kind: "captured" }),
  ])
  const saved = await savedMarkers(page, desk.ids.scroll)
  expect(saved).toHaveLength(review.before.length + 1)
  expect(saved.slice(0, -1)).toEqual(review.before)
  const mark = saved.at(-1)
  expect(mark?.note).toBe(note)
  if (!mark?.picture) throw new Error("Missing saved picture")
  const picture = await page.request.get(new URL(mark.picture.src, desk.origin).href)
  expect(picture.ok()).toBe(true)
  expect(await picture.body()).toEqual(preview)
})

test("reports zero visible frame area at capture time", async ({ chromePage: page, desk }) => {
  await page.addInitScript(() => {
    if (window !== window.top) return
    const moveFrame = (event: MessageEvent<unknown>) => {
      const { source, data } = event
      const iframe = document.querySelector('[data-html-pane="a"] iframe')
      if (!(iframe instanceof HTMLIFrameElement)) return
      if (source !== iframe.contentWindow || typeof data !== "object" || data === null ||
        !("desk" in data) || data.desk !== "draft") return
      window.removeEventListener("message", moveFrame, true)
      iframe.style.transform = "translateX(200vw)"
    }
    window.addEventListener("message", moveFrame, true)
  })
  const review = await beginReview(page, desk)
  await holdCaptureReply(page)
  await review.row.click()
  await waitForHeldCapture(page)
  await page.locator('[data-html-pane="a"] iframe').evaluate((iframe) => {
    if (!(iframe instanceof HTMLIFrameElement)) throw new Error("Missing frame")
    if (iframe.getBoundingClientRect().left < innerWidth) throw new Error("Frame is still visible")
    iframe.style.removeProperty("transform")
  })
  await releaseCaptureReply(page)
  await review.expectFailure("A keretből most semmi nem látszik a képernyőn.")
})

for (const image of ["corrupt PNG", "PNG with no crop pixels"]) {
  test(`reports an unusable picture for a ${image}`, async ({ chromePage: page, desk }) => {
    const review = await beginReview(page, desk)
    await holdCaptureReply(page)
    await review.row.click()
    await waitForHeldCapture(page)
    const replacement = image === "corrupt PNG" ? "data:image/png;base64,AAAA" : await page.evaluate(() => {
      const pixel = document.createElement("canvas")
      pixel.width = innerWidth
      pixel.height = 1
      return pixel.toDataURL("image/png")
    })
    await releaseCaptureReply(page, replacement)
    await review.expectFailure(unusableImage)
  })
}

test("reports a real inactive tab during capture", async ({ chromePage: page, desk }) => {
  const review = await beginReview(page, desk)
  await traceCapture(page)
  const other = await page.context().newPage()
  try {
    await other.goto(`${desk.origin}/?other`)
    await page.bringToFront()
    await activateOtherTabDuringCapture(page, other.url())
    await review.row.click()
    await page.evaluate(() => new Promise<void>((resolve) => {
      function check() {
        if (!window.captureReplies.some(({ error }) => error === "inactive")) return
        window.removeEventListener("message", check)
        resolve()
      }
      window.addEventListener("message", check)
      check()
    }))
    await page.bringToFront()
    await review.expectFailure("A kép csak akkor készül el, ha ez a fül van elöl.")
  } finally {
    await other.close()
  }
})

test("reports a general capture error from Chrome", async ({ chromePage: page, desk }) => {
  const review = await beginReview(page, desk)
  await traceCapture(page)
  await askChromeToCaptureMissingWindow(page)
  await review.row.click()
  await review.expectFailure(browserFailure)
  expect(await page.evaluate(() => window.captureReplies)).toEqual([
    expect.objectContaining({ kind: "capture-failed", error: expect.stringContaining("No window with id") }),
  ])
})

test("takes two pictures in three clicks, reports Chrome quota, and accepts the next capture", async ({ chromePage: page, desk }) => {
  await traceClicks(page)
  const review = await beginReview(page, desk)
  await traceCapture(page)
  const plus = review.row.locator('button[data-step="1"]')
  await plus.scrollIntoViewIfNeeded()
  const button = await plus.elementHandle()
  const center = await button.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return { x: left + width / 2, y: top + height / 2 }
  })
  const iframe = await review.frame.owner().elementHandle()
  const frame = await iframe.contentFrame()
  if (!frame) throw new Error("Missing capture frame")
  await traceQuota(iframe, frame)
  const captureRecovery = await controlCaptureQuota(page)
  const captureFields = review.picture.or(review.note)
  let offset = 3
  const click = (previousCapture?: number) => {
    // Two points on the same button ensure a fresh pointer move when the frame returns to the same position.
    offset = -offset
    return clickFrameButton(page, button, iframe, captureFields, { x: center.x + offset, y: center.y, previousCapture })
  }

  const noteText = "Félkész megjegyzés"
  await click()
  await waitForNextClick(page, frame, 0)
  await page.keyboard.insertText(noteText)
  await click(0)
  await waitForNextClick(page, frame, 1)
  await click(1)

  await review.expectFailure(browserFailure)
  await rendered(page, () => page.evaluate(() =>
    window.capturePreviews[0]?.frameAt !== undefined && window.capturePreviews[1]?.frameAt !== undefined), Boolean)
  const { requests, replies, previews, note } = await page.evaluate(() => ({
    requests: window.captureRequests, replies: window.captureReplies, previews: window.capturePreviews, note: window.captureNote,
  }))
  const [first, second, third] = requests
  if (!first || !second || !third) throw new Error("Missing one of the three capture requests")
  expect(requests).toHaveLength(3)
  const { clicks, overlays, timeOrigin } = await frame.evaluate(() => ({
    clicks: window.captureClickTimes, overlays: window.captureOverlays, timeOrigin: performance.timeOrigin,
  }))
  expect(clicks).toHaveLength(3)
  const [firstClick] = clicks
  if (firstClick === undefined) throw new Error("Missing first browser click")
  expect(replies).toEqual([
    expect.objectContaining({ id: first.id, kind: "captured" }),
    expect.objectContaining({ id: second.id, kind: "captured" }),
    expect.objectContaining({
      id: third.id, kind: "capture-failed",
      error: expect.stringContaining("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND"),
    }),
  ])
  expect(previews).toHaveLength(2)
  for (const [index, request] of [first, second].entries()) {
    const preview = previews[index]
    const overlay = overlays[index]
    if (!preview?.decode || !overlay?.press) throw new Error(`Missing decoded preview or overlay for capture ${request.id}`)
    expect(preview).toMatchObject({ id: request.id, loaded: true, exposed: true, decode: { ok: true } })
    expect(preview.decode.at).toBeGreaterThanOrEqual(preview.loadAt)
    expect(preview.frameAt).toBeGreaterThanOrEqual(preview.decode.at)
    expect(overlay.opacity).toBe("1")
    expect(overlay.press.opacity).toBe("1")
    expect(overlay.at).toBeLessThan(clicks[index + 1] ?? 0)
    expect(overlay.press.at).toBeGreaterThanOrEqual(overlay.at)
    expect(overlay.press.at).toBeLessThanOrEqual(clicks[index + 1] ?? 0)
  }
  if (!note) throw new Error("Missing sampled draft note")
  expect(note.value).toBe(noteText)
  expect(note.inputAt).toBeGreaterThan(timeOrigin + firstClick)
  expect(note.sampledAt).toBeGreaterThanOrEqual(note.inputAt)
  expect(note.sampledAt).toBeLessThan(timeOrigin + (overlays[0]?.press?.at ?? 0))
  await screenshot(page, "capture-warning.png")

  await Promise.all([click(), captureRecovery()])
  await rendered(page, () => page.evaluate(() => window.captureReplies.length === 4), Boolean)
  expect(await page.evaluate(() => window.captureReplies[3]?.kind)).toBe("captured")
  await expect(review.picture).toBeVisible()
  await expect(review.picture).toBeInViewport()
  await expect(review.note).toHaveValue("")
  await review.expectOverlays()
  await review.expectUnchanged()
  await screenshot(page, "restored-overlays.png")
})
