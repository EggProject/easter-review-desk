import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Locator, type Page } from "@playwright/test"
import { openReview } from "../html-mark-capture/fixture.ts"
import { savedMarkers, test, viewport } from "./fixture.ts"
import { holdCaptureReply, releaseCaptureReply, waitForHeldCapture } from "./held-capture.ts"

test.use({ viewport, deviceScaleFactor: 1, colorScheme: "light" })
test.setTimeout(90000)

const evidence = new URL("../../../../docs/evidence/issue-286/", import.meta.url)
const draw = (page: Page) => page.getByRole("button", { name: "Jelölés rajzolása", exact: true })
const note = (page: Page) => page.getByRole("textbox", { name: "Mit látsz itt?" })
const form = (page: Page) => page.locator("form").filter({ has: note(page) })
const cancel = (page: Page) => form(page).getByRole("button", { name: "Mégse" })
const mainFrame = (page: Page) => page.locator('[data-html-pane="a"] iframe')

async function beginCapture(page: Page, iframe: Locator) {
  const frame = iframe.contentFrame()
  await draw(page).click()
  await expect(frame.locator("html")).toHaveCSS("touch-action", "none")
  await frame.locator("#row-mug").click()
  await waitForHeldCapture(page)
}

test("locks the HTML draft while the picture is pending and restores the leave control on Stay", async ({ chromePage: page, desk }) => {
  await holdCaptureReply(page)
  await openReview(page, desk, "scroll")
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  const widths = page.getByRole("group", { name: "Nézet szélessége" }).getByRole("button")
  const rows = page.getByRole("list", { name: "Jelölések" }).locator('button[data-slot="item"]')
  const decisions = ["Elfogadom", "Elfogadom változtatással", "Egyik sem jó"]
    .map((name) => page.getByRole("button", { name, exact: true }))
  await page.getByRole("textbox", { name: "Megjegyzés vagy kért változtatás" }).fill("A kosár elrendezése megfelelő.")
  for (const decision of decisions) await expect(decision).toBeEnabled()
  await expect(rows).toHaveCount(5)
  await expect(rows.filter({ hasText: "Lila agentjelölés" })).toBeEnabled()
  const widthCount = await widths.count()
  expect(widthCount).toBeGreaterThan(1)

  await beginCapture(page, mainFrame(page))
  const skeleton = form(page).locator('[data-slot="skeleton"]')
  await expect(skeleton).toBeVisible()
  await expect(skeleton).toHaveCSS("height", "192px")
  await expect(form(page).getByRole("status")).toHaveText("Kép készül")
  await expect(note(page)).toBeDisabled()
  const save = form(page).getByRole("button", { name: "Mentés" })
  await expect(save).toBeDisabled()
  await expect(cancel(page)).toBeEnabled()
  await expect(draw(page)).toBeDisabled()
  await expect(widths).toHaveCount(widthCount)
  await expect(rows).toHaveCount(5)
  for (const control of [...await widths.all(), ...await rows.all(), ...decisions]) {
    await expect(control).toBeDisabled()
  }

  expect(await page.evaluate(() => innerWidth)).toBe(1400)
  await save.scrollIntoViewIfNeeded()
  await expect(skeleton).toBeInViewport()
  await expect(save).toBeInViewport()
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL("capture-pending.png", evidence)), scale: "css", animations: "disabled" })

  const back = page.getByRole("button", { name: "Vissza", exact: true })
  await back.click()
  const guard = page.getByRole("alertdialog", { name: "Eldobod a félkész megjegyzést?" })
  await expect(guard).toHaveAccessibleDescription("A beírt megjegyzés és a jelölés nem mentődik.")
  await expect(guard.getByRole("button", { name: "Eldobom" })).toBeVisible()
  await guard.getByRole("button", { name: "Maradok" }).click()
  await expect(guard).toBeHidden()
  await expect(back).toBeFocused()
  await expect(skeleton).toBeVisible()

  await releaseCaptureReply(page)
  await expect(form(page).getByRole("img", { name: "A megjelölt HTML-oldal" })).toBeVisible()
  await expect(note(page)).toBeEnabled()
})

for (const action of ["Cancel", "Escape"] as const) {
  test(`drops a late HTML picture after ${action} without reopening the form or changing stored marks`, async ({ chromePage: page, desk }) => {
    await holdCaptureReply(page)
    await openReview(page, desk, "scroll")
    const before = await savedMarkers(page, desk.ids.scroll)
    const iframe = mainFrame(page)
    await beginCapture(page, iframe)
    await expect(note(page)).toBeDisabled()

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
    expect(await savedMarkers(page, desk.ids.scroll)).toEqual(before)
  })
}

test("shows the same pending form in an enlarged HTML variant and discards its late reply on Escape", async ({ chromePage: page, desk }) => {
  await holdCaptureReply(page)
  await openReview(page, desk, "variants")
  const before = await savedMarkers(page, desk.ids.variants)
  await page.getByRole("button", { name: "Összesítő jobb oldalt nagyítása" }).click()
  const dialog = page.getByRole("dialog")
  const width = dialog.getByRole("button", { name: "390 px", exact: true })
  await width.click()
  await beginCapture(page, dialog.locator("iframe"))
  await expect(form(page).locator('[data-slot="skeleton"]')).toBeVisible()
  await expect(note(page)).toBeDisabled()
  await expect(form(page).getByRole("button", { name: "Mentés" })).toBeDisabled()
  await expect(width).toBeDisabled()
  await page.keyboard.press("Escape")

  await expect(form(page)).toHaveCount(0)
  await releaseCaptureReply(page)
  await expect(dialog).toBeVisible()
  await expect(form(page)).toHaveCount(0)
  await expect(width).toBeEnabled()
  expect(await savedMarkers(page, desk.ids.variants)).toEqual(before)
})
