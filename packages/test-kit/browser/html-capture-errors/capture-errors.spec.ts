import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { config } from "./config.ts"
import { config as frameConfig } from "../frame-messages/config.ts"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { markNumbers, observeFrames } from "../frame-messages/instrumentation.ts"
import { openReview } from "../html-mark-capture/fixture.ts"
import { savedMarkers, test, viewport } from "./fixture.ts"

test.use({ viewport, deviceScaleFactor: frameConfig.deviceScaleFactor, colorScheme: frameConfig.colorScheme })

const evidence = new URL(config.errorsDirectory, import.meta.url)
const numbers = ["1", "2", "3", "4", "5"]
const draw = (page: Page) => page.getByRole("button", { name: "Jelölés rajzolása", exact: true })
const visibility = (page: Page) => page.getByRole("switch", { name: "Jelölések", exact: true })
const note = (page: Page) => page.getByRole("textbox", { name: "Mit látsz itt?" })
const pane = (page: Page, side = "a") => page.locator(`[data-html-pane="${side}"] iframe`)

async function showSavedMarks(page: Page, url: string) {
  await observeFrames(page)
  await page.goto(url)
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  expect(await rendered(pane(page).contentFrame().locator("html"), () => markNumbers(pane(page).contentFrame().locator("html")), matches(numbers))).toEqual(numbers)
  await expect(page.getByText("Lila agentjelölés", { exact: true })).toBeVisible()
}

test("keeps earlier HTML marks visible and disables drawing in Chrome without the extension", async ({ page, desk }) => {
  await page.addInitScript(() => {
    if (window !== window.top) return
    window.addEventListener("message", ({ source, data }: MessageEvent<unknown>) => {
      if (source !== window || typeof data !== "object" || data === null ||
        !("reviewDesk" in data) || data.reviewDesk !== "hello") return
      window.postMessage({ reviewDesk: "ready", id: "unrelated", version: "fixture" }, location.origin)
    })
  })
  await showSavedMarks(page, `${desk.origin}/?review=${desk.ids.scroll}`)
  await expect(draw(page)).toBeDisabled()
  const alert = page.getByRole("alert").filter({ hasText: "A jelöléshez bővítmény kell" })
  await expect(alert.getByText("Telepítsd vagy engedélyezd a Review Desk bővítményt a Chrome-ban. Mentsd a Desk címét a bővítmény beállításaiban, majd töltsd újra az oldalt.", { exact: true })).toBeVisible()
  expect(await rendered(pane(page).contentFrame().locator("html"), () => markNumbers(pane(page).contentFrame().locator("html")), matches(numbers))).toEqual(numbers)
  expect(await page.evaluate(() => innerWidth)).toBe(viewport.width)
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL("capture-disabled.png", evidence)), scale: defaults.rendering.cssScale })
})

test("keeps earlier HTML marks visible when the installed extension refuses the address", async ({ refusedPage: page, desk }) => {
  await showSavedMarks(page, `${desk.origin}/?review=${desk.ids.scroll}`)
  const alert = page.getByRole("alert").filter({ hasText: "A bővítmény ezt a címet nem szolgálja ki" })
  await expect(alert.getByText("Ellenőrizd, hogy a bővítmény beállításaiban mentett cím egyezik-e a megnyitott Desk címével. Mentsd a helyes címet, majd töltsd újra az oldalt.", { exact: true })).toBeVisible()
  await expect(draw(page)).toBeDisabled()
  expect(await rendered(pane(page).contentFrame().locator("html"), () => markNumbers(pane(page).contentFrame().locator("html")), matches(numbers))).toEqual(numbers)
})

test("enforces the marks switch lock and keeps earlier drawings visible after a successful new mark", async ({ chromePage: page, desk }) => {
  await showSavedMarks(page, `${desk.origin}/?review=${desk.ids.scroll}`)
  const frame = pane(page).contentFrame()
  const root = frame.locator("html")
  const old = await savedMarkers(page, desk.ids.scroll)
  await expect(draw(page)).toBeEnabled()
  await expect(visibility(page)).toBeChecked()
  await visibility(page).click()
  await expect(visibility(page)).not.toBeChecked()
  await expect(draw(page)).toBeDisabled()
  expect(await rendered(root, () => markNumbers(root), matches([]))).toEqual([])
  await visibility(page).click()
  expect(await rendered(root, () => markNumbers(root), matches(numbers))).toEqual(numbers)
  await draw(page).click()
  await expect(root).toHaveCSS("touch-action", "none")
  await expect(visibility(page)).toBeDisabled()
  await expect(visibility(page)).toBeChecked()

  await frame.locator("#row-mug").click()
  await expect(page.locator("form").getByRole("img", { name: "A megjelölt HTML-oldal" })).toBeVisible()
  await note(page).fill("Új jelölés a bögrén")
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(note(page)).toHaveCount(0)
  await expect(visibility(page)).toBeEnabled()
  expect(await rendered(root, () => markNumbers(root), matches([...numbers, "6"]))).toEqual([...numbers, "6"])
  const current = await savedMarkers(page, desk.ids.scroll)
  expect(current).toHaveLength(old.length + 1)
  expect(current.slice(0, old.length)).toEqual(old)
  expect(current.at(-1)?.note).toBe("Új jelölés a bögrén")
})

test("keeps arrow scrolling inside the focused iframe and Escape on the same review with decision actions", async ({ chromePage: page, desk }) => {
  await openReview(page, desk, "scroll")
  const iframe = pane(page)
  const root = iframe.contentFrame().locator("html")
  const reviewUrl = page.url()
  const heading = page.getByRole("heading", { name: "Kosár terméklistával" })
  const decisions = ["Elfogadom", "Elfogadom változtatással", "Egyik sem jó"]
    .map((name) => page.getByRole("button", { name, exact: true }))
  for (const decision of decisions) await expect(decision).toBeVisible()
  await draw(page).click()
  await expect(iframe).toBeFocused()
  await expect(root).toHaveCSS("touch-action", "none")
  const innerScroll = () => root.evaluate((el) => el.ownerDocument.scrollingElement?.scrollTop ?? 0)
  const outerScroll = () => iframe.evaluate((el) => {
    const offsets = [document.scrollingElement?.scrollTop]
    for (let node = el.parentElement; node; node = node.parentElement) offsets.push(node.scrollTop)
    return offsets
  })
  const outerBefore = await outerScroll()
  const innerBefore = await innerScroll()
  await page.keyboard.press("ArrowDown")
  expect(await rendered(root, innerScroll, value => value > innerBefore)).toBeGreaterThan(innerBefore)
  expect(await outerScroll()).toEqual(outerBefore)
  await page.keyboard.press("Escape")
  await expect(draw(page)).toBeFocused()
  await expect(draw(page)).toHaveAttribute("aria-pressed", "false")
  await expect(root).toHaveCSS("touch-action", "auto")
  await expect(page).toHaveURL(reviewUrl)
  await expect(heading).toBeVisible()
  for (const decision of decisions) await expect(decision).toBeVisible()
})

for (const gesture of ["outside release and buttonless return", "browser pointer cancellation"] as const) {
  test(`leaves an empty draft and zero new marks after ${gesture}`, async ({ chromePage: page, desk }) => {
    await observeFrames(page)
    if (gesture === "outside release and buttonless return") {
      await page.addInitScript(() => {
        window.addEventListener("pointermove", (event) => {
          if (event.isTrusted) document.documentElement.setAttribute("data-pointer-buttons", String(event.buttons))
        }, { capture: true })
      })
    }
    await openReview(page, desk, "pair")
    const before = await savedMarkers(page, desk.ids.pair)
    await page.getByRole("button", { name: "390 px", exact: true }).click()
    const iframe = pane(page, "b")
    const frame = iframe.contentFrame()
    const root = frame.locator("html")
    await draw(page).click()
    await expect(root).toHaveCSS("touch-action", "none")
    const target = await frame.locator("#row-mug").boundingBox()
    const bounds = await iframe.boundingBox()
    if (!target || !bounds) throw new Error("Missing gesture geometry")
    const x = target.x + 30
    const y = target.y + 30
    if (gesture === "outside release and buttonless return") {
      await page.mouse.move(x, y)
      await page.mouse.down()
      expect(await rendered(root, () => root.evaluate(() => window.captureTrace.down), value => value !== undefined)).toBeDefined()
      await page.mouse.move(bounds.x - 12, y, { steps: frameConfig.pointerSteps })
      await expect(root).toHaveAttribute("data-pointer-buttons", "1")
      await page.mouse.up()
      await page.mouse.move(x, y)
      await expect(root).toHaveAttribute("data-pointer-buttons", "0")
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
    // The engine removes its presentation signal when it posts a draft. Let the page receive any draft before checking its absence.
    await expect(root.locator("desk-marks-presented")).toHaveCount(0)
    await page.evaluate(() => new Promise<void>((resolve) => { requestAnimationFrame(() => { resolve() }) }))
    const drafts = await page.evaluate(() => window.deskTrace?.filter(({ data }) =>
      typeof data === "object" && data !== null && "desk" in data && data.desk === "draft"))
    expect(drafts).toEqual([])
    await expect(note(page)).toHaveCount(0)
    expect(await page.evaluate(() => window.captureTrace.requests)).toBe(0)
    expect(await savedMarkers(page, desk.ids.pair)).toEqual(before)
  })
}
