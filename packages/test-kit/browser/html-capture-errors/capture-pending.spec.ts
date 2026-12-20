import { config as defaults } from "../../src/config.ts"
import { config } from "./config.ts"
import { config as frameConfig } from "../frame-messages/config.ts"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Locator, type Page } from "@playwright/test"
import { openReview } from "../html-mark-capture/fixture.ts"
import { savedMarkers, test, viewport } from "./fixture.ts"
import { holdCaptureReply, releaseCaptureReply, waitForHeldCapture } from "./held-capture.ts"

test.use({ viewport, deviceScaleFactor: frameConfig.deviceScaleFactor, colorScheme: frameConfig.colorScheme })

const evidence = new URL(config.pendingDirectory, import.meta.url)
const draw = (page: Page) => page.getByRole("button", { name: "Jelölés rajzolása", exact: true })
const note = (page: Page) => page.getByRole("textbox", { name: "Mit látsz itt?" })
const form = (page: Page) => page.locator("form").filter({ has: note(page) })
const save = (page: Page) => form(page).getByRole("button", { name: "Mentés" })
const cancel = (page: Page) => form(page).getByRole("button", { name: "Mégse" })
const mainFrame = (page: Page) => page.locator('[data-html-pane="a"] iframe')

async function selectRow(page: Page, iframe: Locator) {
  const frame = iframe.contentFrame()
  await draw(page).click()
  await expect(frame.locator("html")).toHaveCSS("touch-action", "none")
  await frame.locator("#row-mug").click()
}

async function beginCapture(page: Page, iframe: Locator) {
  await holdCaptureReply(page)
  await selectRow(page, iframe)
  await waitForHeldCapture(page)
}

async function savePicture(page: Page, iframe: Locator) {
  await selectRow(page, iframe)
  await note(page).fill("Mentett jelölés képpel")
  await save(page).click()
  await expect(form(page)).toHaveCount(0)
}

async function expectMarkControls(scope: Page | Locator, rowCount: number, disabled: boolean) {
  const list = scope.getByRole("list", { name: "Jelölések" })
  const rows = list.locator('button[data-slot="item"]')
  const pictures = list.getByRole("button", { name: /^\d+\. jelölés képe$/ })
  await expect(rows).toHaveCount(rowCount)
  await expect(pictures).toHaveCount(1)
  for (const control of [...await rows.all(), pictures]) {
    if (disabled) await expect(control).toBeDisabled()
    else await expect(control).toBeEnabled()
  }
}

test("locks the HTML draft while the picture is pending and restores the leave control on Stay", async ({ chromePage: page, desk }) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") })
  await openReview(page, desk, "scroll")
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  const iframe = mainFrame(page)
  await savePicture(page, iframe)
  const widths = page.getByRole("group", { name: "Nézet szélessége" }).getByRole("button")
  const decisions = ["Elfogadom", "Elfogadom változtatással", "Egyik sem jó"]
    .map((name) => page.getByRole("button", { name, exact: true }))
  await page.getByRole("textbox", { name: "Megjegyzés vagy kért változtatás" }).fill("A kosár elrendezése megfelelő.")
  for (const decision of decisions) await expect(decision).toBeEnabled()
  await expectMarkControls(page, 6, false)
  const widthCount = await widths.count()
  expect(widthCount).toBeGreaterThan(1)

  // Keep the extension response pending through the screenshot and leave
  // dialog. The deadline itself is exercised in capture-reasons.spec.ts.
  await holdCaptureReply(page)
  await draw(page).click()
  const frame = iframe.contentFrame()
  await expect(frame.locator("html")).toHaveCSS("touch-action", "none")
  await page.clock.pauseAt(new Date("2026-01-01T00:05:00Z"))
  await frame.locator("#row-mug").click()
  await page.clock.runFor(32)
  await waitForHeldCapture(page)
  const skeleton = form(page).locator('[data-slot="skeleton"]')
  await expect(skeleton).toBeVisible()
  await expect(skeleton).toHaveCSS("height", "192px")
  await expect(form(page).getByRole("status")).toHaveText("Kép készül")
  await expect(note(page)).toBeDisabled()
  await expect(form(page).getByText("Mit látsz itt?", { exact: true })).toHaveCSS("opacity", "1")
  await expect(save(page)).toBeDisabled()
  await expect(cancel(page)).toBeEnabled()
  await expect(draw(page)).toBeDisabled()
  await expect(widths).toHaveCount(widthCount)
  await expectMarkControls(page, 6, true)
  for (const control of [...await widths.all(), ...decisions]) {
    await expect(control).toBeDisabled()
  }

  expect(await page.evaluate(() => innerWidth)).toBe(viewport.width)
  await save(page).scrollIntoViewIfNeeded()
  await expect(skeleton).toBeInViewport()
  await expect(save(page)).toBeInViewport()
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL("capture-pending.png", evidence)), scale: defaults.rendering.cssScale, animations: defaults.rendering.animations })

  const back = page.getByRole("button", { name: "Vissza", exact: true })
  await back.click()
  const guard = page.getByRole("alertdialog", { name: "Eldobod a félkész megjegyzést?" })
  await expect(guard).toHaveAccessibleDescription("A beírt megjegyzés és a jelölés nem mentődik.")
  await expect(guard.getByRole("button", { name: "Eldobom" })).toBeVisible()
  await guard.getByRole("button", { name: "Maradok" }).click()
  await page.clock.resume()
  await expect(guard).toBeHidden()
  await expect(back).toBeFocused()
  await expect(skeleton).toBeVisible()

  await releaseCaptureReply(page)
  await expect(form(page).getByRole("img", { name: "A megjelölt HTML-oldal" })).toBeVisible()
  await expect(note(page)).toBeEnabled()
  await expectMarkControls(page, 6, false)
})

for (const action of ["Cancel", "Escape"] as const) {
  test(`drops a late HTML picture after ${action} without reopening the form or changing stored marks`, async ({ chromePage: page, desk }) => {
    await openReview(page, desk, "scroll")
    await page.getByRole("button", { name: "390 px", exact: true }).click()
    const iframe = mainFrame(page)
    await savePicture(page, iframe)
    const before = await savedMarkers(page, desk.ids.scroll)
    await beginCapture(page, iframe)
    await expect(note(page)).toBeDisabled()
    await expectMarkControls(page, 6, true)

    if (action === "Cancel") await cancel(page).click()
    else {
      await expect(iframe).toBeFocused()
      await page.keyboard.press("Escape")
    }
    await expect(draw(page)).toBeFocused()
    await expect(draw(page)).toHaveAttribute("aria-pressed", "false")
    await expect(form(page)).toHaveCount(0)

    await releaseCaptureReply(page)
    await expect(form(page)).toHaveCount(0)
    await expect(draw(page)).toBeFocused()
    await expectMarkControls(page, 6, false)
    expect(await savedMarkers(page, desk.ids.scroll)).toEqual(before)
  })
}

test("shows the same pending form in an enlarged HTML variant and discards its late reply on Escape", async ({ chromePage: page, desk }) => {
  await openReview(page, desk, "variants")
  await page.getByRole("button", { name: "Összesítő jobb oldalt nagyítása" }).click()
  const dialog = page.getByRole("dialog")
  const width = dialog.getByRole("button", { name: "390 px", exact: true })
  await width.click()
  const iframe = dialog.locator("iframe")
  await savePicture(page, iframe)
  const before = await savedMarkers(page, desk.ids.variants)
  await beginCapture(page, iframe)
  await expect(form(page).locator('[data-slot="skeleton"]')).toBeVisible()
  await expect(note(page)).toBeDisabled()
  await expect(save(page)).toBeDisabled()
  await expect(width).toBeDisabled()
  await expectMarkControls(dialog, 1, true)
  await page.keyboard.press("Escape")

  await expect(form(page)).toHaveCount(0)
  await releaseCaptureReply(page)
  await expect(dialog).toBeVisible()
  await expect(form(page)).toHaveCount(0)
  await expect(width).toBeEnabled()
  await expectMarkControls(dialog, 1, false)
  expect(await savedMarkers(page, desk.ids.variants)).toEqual(before)
})
