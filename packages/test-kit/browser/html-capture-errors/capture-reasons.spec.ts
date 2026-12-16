import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Locator, type Page } from "@playwright/test"
import { previewBytes } from "../html-mark-capture/pictures.ts"
import { traceCapture, traceClicks } from "./capture-trace.ts"
import { activateOtherTabDuringCapture, askChromeToCaptureMissingWindow, changeCaptureAddress } from "./chrome-faults.ts"
import { beginReview } from "./failure-fixture.ts"
import { savedMarkers, test, viewport } from "./fixture.ts"
import { holdCaptureReply, releaseCaptureReply, waitForHeldCapture } from "./held-capture.ts"

test.setTimeout(90000)

const browserFailure = "A böngésző nem adott képet."
const unusableImage = "A képet nem sikerült feldolgozni."
const evidence = new URL("../../../../docs/evidence/issue-287/", import.meta.url)

async function screenshot(page: Page, name: string) {
  expect(await page.evaluate(() => innerWidth)).toBe(viewport.width)
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL(name, evidence)), scale: "css", animations: "disabled" })
}

async function clickFrameButton(page: Page, button: Locator) {
  // Wait for Chrome to hit-test the remote frame after the preview scrolls the form.
  await expect.poll(async () => {
    await button.hover()
    return button.evaluate((element) => element.matches(":hover"))
  }, { intervals: [16] }).toBe(true)
  await page.mouse.down()
  await page.mouse.up()
}

test("times out after 3000 ms, drops the late picture, and crops a new picture with saved overlays", async ({ chromePage: page, desk }) => {
  const review = await beginReview(page, desk)
  await traceCapture(page)
  await holdCaptureReply(page)
  await review.row.click()
  await waitForHeldCapture(page)
  await expect(review.note).toBeDisabled()
  await expect(review.root.locator("desk-marks-layer")).toHaveCSS("opacity", "0")
  await review.expectFailure("A bővítmény nem válaszolt időben.")
  const elapsed = await page.evaluate(() => (window.captureFailureTime ?? 0) - (window.captureRequests[0]?.time ?? 0))
  expect(elapsed).toBeGreaterThanOrEqual(2990)
  expect(elapsed).toBeLessThan(3500)
  console.log(`Timeout toast appeared ${elapsed.toFixed(1)} ms after the request`)

  await releaseCaptureReply(page)
  await expect(review.form).toHaveCount(0)
  await review.expectOverlays()
  await review.expectUnchanged()
  await review.row.click()
  await expect(review.picture).toBeVisible()
  await expect.poll(() => review.picture.evaluate((element) =>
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
    await page.waitForFunction(() => window.captureReplies.some(({ error }) => error === "inactive"), undefined, { polling: 50 })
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

test("takes two pictures within three clicks, reports Chrome quota, and retries after a second", async ({ chromePage: page, desk }) => {
  await traceClicks(page)
  const review = await beginReview(page, desk)
  await traceCapture(page)
  const plus = review.row.locator('button[data-step="1"]')

  for (const count of [1, 2]) {
    await test.step(`Capture picture ${String(count)}`, async () => {
      await clickFrameButton(page, plus)
      await page.waitForFunction((count) => window.captureReplies.length === count, count)
      await review.picture.evaluate(async (element) => {
        if (!(element instanceof HTMLImageElement)) throw new Error("Missing picture")
        await element.decode()
        // The preview scrolls the form into view when the image loads.
        await new Promise<void>((resolve) => { requestAnimationFrame(() => { resolve() }) })
      })
    })
    await review.root.evaluate((root) => new Promise<void>((resolve) => {
      const layer = root.querySelector("desk-marks-layer")
      if (!layer) throw new Error("Missing overlay")
      if (getComputedStyle(layer).opacity === "1") {
        resolve()
        return
      }
      const observer = new MutationObserver(() => {
        if (getComputedStyle(layer).opacity !== "1") return
        observer.disconnect()
        resolve()
      })
      observer.observe(layer, { attributes: true })
    }))
    if (count === 1) {
      await review.note.evaluate((element) => {
        if (!(element instanceof HTMLTextAreaElement)) throw new Error("Missing note")
        element.focus({ preventScroll: true })
      })
      await page.keyboard.insertText("Félkész megjegyzés")
      await expect(review.note).toHaveValue("Félkész megjegyzés")
    }
  }
  await clickFrameButton(page, plus)
  await review.expectFailure(browserFailure)
  const { requests, replies } = await page.evaluate(() => ({
    requests: window.captureRequests, replies: window.captureReplies,
  }))
  const [first, second, third] = requests
  if (!first || !second || !third) throw new Error("Missing one of the three capture requests")
  expect(requests).toHaveLength(3)
  const clicks = await review.root.evaluate(() => window.captureClickTimes)
  expect(clicks).toHaveLength(3)
  const [firstClick, , thirdClick] = clicks
  if (firstClick === undefined || thirdClick === undefined) throw new Error("Missing browser click times")
  expect(thirdClick - firstClick).toBeLessThanOrEqual(500)
  expect(replies).toEqual([
    expect.objectContaining({ id: first.id, kind: "captured" }),
    expect.objectContaining({ id: second.id, kind: "captured" }),
    expect.objectContaining({
      id: third.id, kind: "capture-failed",
      error: expect.stringContaining("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND"),
    }),
  ])
  console.log(`Three clicks in ${(thirdClick - firstClick).toFixed(1)} ms; Chrome replied`, replies[2]?.error)
  await screenshot(page, "capture-warning.png")

  await page.waitForFunction((time) => performance.now() >= time + 1000, third.time)
  await clickFrameButton(page, plus)
  await page.waitForFunction(() => window.captureReplies.length === 4)
  expect(await page.evaluate(() => window.captureReplies[3]?.kind)).toBe("captured")
  await expect(review.picture).toBeVisible()
  await expect(review.picture).toBeInViewport()
  await expect(review.note).toHaveValue("")
  await review.expectOverlays()
  await review.expectUnchanged()
  await screenshot(page, "restored-overlays.png")
})
