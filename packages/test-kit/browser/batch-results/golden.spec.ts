import { suite as scenario } from "./config.ts"
import { config } from "@easter-review-desk/browser-harness/config"
import { readFile } from "node:fs/promises"
import { expect, type Locator } from "@playwright/test"
import {
  drag,
  editor,
  insideViewport,
  overlayGeometry,
  saveMark,
  saveNote,
  scrollCardAndAncestorsToTop,
} from "./editor.ts"
import { test } from "./fixture.ts"
import { decodeGolden, goldenFile } from "./golden.ts"

test.use({ viewport: config.browser.viewport, colorScheme: config.rendering.colorScheme })

async function expectZeroScrollOffsets(locator: Locator) {
  const ancestorOffsets = await locator.evaluate((element) => {
    const offsets: { scrollTop: number; scrollLeft: number }[] = []
    let current: HTMLElement | null =
      element instanceof HTMLElement ? element : element.parentElement
    while (current) {
      offsets.push({
        scrollTop: current.scrollTop,
        scrollLeft: current.scrollLeft,
      })
      current = current.parentElement
    }
    return offsets
  })
  for (const offset of ancestorOffsets) {
    expect(offset).toEqual({ scrollTop: 0, scrollLeft: 0 })
  }
}

test("matches 1440 x 900 DPR 2 sorozat and reopening first reviewed row preserving state", async ({
  page,
  batch,
}, testInfo) => {
  const golden = decodeGolden(JSON.parse(await readFile(goldenFile, "utf8")))
  const viewport = page.viewportSize()
  expect(viewport).toEqual({
    width: golden.viewport.width,
    height: golden.viewport.height,
  })
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(
    golden.viewport.deviceScaleFactor
  )

  await batch.open({ approveInitial: 4 })
  const ui = editor(page)
  await expect(ui.frame).toHaveAttribute(
    "data-frame-id",
    golden.scenes.sorozat.firstOpenId
  )

  await expect(ui.ok).toBeEnabled()
  await page.keyboard.press("a")
  await expect(ui.frame).toHaveAttribute(
    "data-frame-id",
    golden.scenes.sorozat.secondOpenId
  )

  await expect(ui.change).toBeEnabled()
  await page.keyboard.press("x")
  await drag(page, ui.picture)
  await ui.mark.fill(golden.scenes.sorozat.markNote)
  await ui.save.click()
  await expect(ui.detail).toBeFocused()

  const sorozatNote = ui.detail.getByText(golden.scenes.sorozat.markNote, {
    exact: true,
  })
  await expect(sorozatNote).toBeVisible()
  const savedMarker = ui.detail.getByRole("button", {
    name: "2. jelölés, Termék szerkesztése, 1440 px",
  })
  expect(await overlayGeometry(savedMarker)).toStrictEqual(
    golden.scenes.sorozat.rect
  )
  await insideViewport(savedMarker)
  await insideViewport(sorozatNote)

  await page.screenshot({
    path: testInfo.outputPath("sorozat.png"),
    animations: config.rendering.animations,
  })

  // Reopen the review preserving state, click the first Vissza a szerkesztőbe, and scroll to top.
  await page.getByRole("button", { name: "Vissza", exact: true }).click()
  await page.getByRole("button", { name: /Megnyitás/ }).click()
  await expect(ui.frame).toBeVisible()

  const savedChangeRow = ui.reviewed
    .getByRole("listitem")
    .filter({ hasText: "Termék szerkesztése · 1440 px" })
  await expect(savedChangeRow).toHaveCount(1)
  await expect(savedChangeRow.locator("[data-slot='badge']")).toHaveText(
    "Változtatás kell"
  )

  const storedBeforeReopen = await batch.read()
  const firstReviewed = storedBeforeReopen.frames.find(
    (frame) => frame.verdict !== undefined
  )
  expect(firstReviewed).toBeDefined()
  const firstReviewedRow = ui.reviewed.getByRole("listitem").first()
  await expect(firstReviewedRow).toContainText(
    `${firstReviewed?.page ?? ""} · ${String(firstReviewed?.shot.width ?? 0)} px`
  )
  await expect(firstReviewedRow.locator("img")).toHaveAttribute(
    "src",
    firstReviewed?.shot.src ?? ""
  )
  expect(firstReviewed?.id).toBe(golden.scenes.sorozat.reopenedId)

  await firstReviewedRow
    .getByRole("button", { name: /vissza a szerkesztőbe/ })
    .click()
  await expect(ui.frame).toHaveAttribute(
    "data-frame-id",
    firstReviewed?.id ?? ""
  )

  await ui.whole.scrollIntoViewIfNeeded()
  await scrollCardAndAncestorsToTop(ui.detail)
  await expectZeroScrollOffsets(ui.detail)

  const agentNote = ui.detail.getByText(golden.agentNote, { exact: true })
  await expect(agentNote).toBeVisible()
  const agentMarker = ui.detail.getByRole("button", {
    name: "1. jelölés, Vezérlőpult, 390 px",
  })
  await expect(agentMarker).toBeVisible()

  const agentGeometry = await overlayGeometry(agentMarker)
  expect(Number.parseFloat(agentGeometry.left)).toBeCloseTo(
    golden.agentRect.x * 100,
    3
  )
  expect(Number.parseFloat(agentGeometry.top)).toBeCloseTo(
    golden.agentRect.y * 100,
    3
  )
  expect(Number.parseFloat(agentGeometry.width)).toBeCloseTo(
    golden.agentRect.w * 100,
    3
  )
  expect(Number.parseFloat(agentGeometry.height)).toBeCloseTo(
    golden.agentRect.h * 100,
    3
  )

  await agentMarker.hover()
  const agentTooltip = page.locator('[data-slot="tooltip-content"][data-open]')
  await expect(agentTooltip).toBeVisible()
  await expect(agentTooltip).toHaveText(golden.agentNote)

  await insideViewport(agentMarker)
  await insideViewport(agentTooltip)
  await expectZeroScrollOffsets(ui.detail)
  await page.screenshot({
    path: testInfo.outputPath("jeloles-sorozat.png"),
    animations: config.rendering.animations,
  })
})

test("matches 1440 x 900 DPR 2 sorozat-atnezett green ellipse mark and independent whole-picture note", async ({
  page,
  batch,
}, testInfo) => {
  const golden = decodeGolden(JSON.parse(await readFile(goldenFile, "utf8")))
  await batch.open({ approveInitial: 4 })
  const ui = editor(page)

  await expect(ui.change).toBeEnabled()
  await page.keyboard.press("x")
  const greenButton = ui.colors.getByRole("button", {
    name: golden.scenes.sorozatAtnezett.color,
  })
  const expectedOutlineColor = await greenButton
    .locator("span")
    .evaluate((node) => getComputedStyle(node).backgroundColor)
  await greenButton.click()
  await ui.detail
    .getByRole("button", { name: golden.scenes.sorozatAtnezett.shape })
    .click()
  await drag(page, ui.picture, { x: 0.15, y: 0.5 }, { x: 0.85, y: 0.8 })
  await ui.mark.fill(golden.scenes.sorozatAtnezett.markNote)
  await ui.save.click()

  const savedMarker = ui.detail.getByRole("button", {
    name: "2. jelölés, Termék szerkesztése, 390 px",
  })
  await expect(savedMarker).toHaveCSS("border-top-left-radius", "50%")
  expect(
    await savedMarker.evaluate((node) => getComputedStyle(node).outlineColor)
  ).toBe(expectedOutlineColor)

  await saveNote(page, golden.scenes.sorozatAtnezett.wholeNote)
  await ui.whole.scrollIntoViewIfNeeded()

  await expect(ui.reviewedHeading).toHaveText("Átnézett képek (5)")
  await expect(
    ui.detail.getByText(golden.scenes.sorozatAtnezett.markNote, { exact: true })
  ).toBeVisible()
  await expect(ui.whole).toHaveValue(golden.scenes.sorozatAtnezett.wholeNote)

  const storedMarkers = (await batch.read()).markers.filter(
    (marker) =>
      marker.frameId === golden.scenes.sorozat.firstOpenId &&
      marker.author === "user"
  )
  expect(storedMarkers).toHaveLength(1)
  const [storedEllipse] = storedMarkers
  if (!storedEllipse) throw new Error("Missing saved ellipse mark")
  expect(storedEllipse).toMatchObject({
    note: golden.scenes.sorozatAtnezett.markNote,
    color: "green",
    shape: "ellipse",
  })
  const ellipseRect = golden.scenes.sorozatAtnezett.rect
  expect(storedEllipse.x).toBeCloseTo(ellipseRect.x, scenario.ellipseDigits)
  expect(storedEllipse.y).toBeCloseTo(ellipseRect.y, scenario.ellipseDigits)
  expect(storedEllipse.w).toBeCloseTo(ellipseRect.w, scenario.ellipseDigits)
  expect(storedEllipse.h).toBeCloseTo(ellipseRect.h, scenario.ellipseDigits)
  const renderedEllipse = await overlayGeometry(savedMarker)
  expect(Number.parseFloat(renderedEllipse.left)).toBeCloseTo(
    ellipseRect.x * 100,
    3
  )
  expect(Number.parseFloat(renderedEllipse.top)).toBeCloseTo(
    ellipseRect.y * 100,
    3
  )
  expect(Number.parseFloat(renderedEllipse.width)).toBeCloseTo(
    ellipseRect.w * 100,
    3
  )
  expect(Number.parseFloat(renderedEllipse.height)).toBeCloseTo(
    ellipseRect.h * 100,
    3
  )

  await page.screenshot({
    path: testInfo.outputPath("sorozat-atnezett.png"),
    animations: config.rendering.animations,
  })
})

test("matches 1440 x 900 DPR 2 sorozat-rendben-kerdes and full-screen note preservation", async ({
  page,
  batch,
}, testInfo) => {
  const golden = decodeGolden(JSON.parse(await readFile(goldenFile, "utf8")))
  await batch.open({ approveInitial: 4 })
  const ui = editor(page)

  await saveMark(page, golden.scenes.sorozatRendbenKerdes.markNote)
  await saveNote(page, golden.scenes.sorozatRendbenKerdes.wholeNote)

  await ui.detail.focus()
  await page.keyboard.press("a")

  const dialog = page.getByRole("alertdialog", {
    name: golden.scenes.sorozatRendbenKerdes.question,
  })
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByText(golden.scenes.sorozatRendbenKerdes.description)
  ).toBeVisible()
  await expect(
    dialog.getByRole("button", {
      name: golden.scenes.sorozatRendbenKerdes.cancel,
    })
  ).toBeVisible()
  await expect(
    dialog.getByRole("button", {
      name: golden.scenes.sorozatRendbenKerdes.confirm,
    })
  ).toBeVisible()

  await page.screenshot({
    path: testInfo.outputPath("sorozat-rendben-kerdes.png"),
    animations: config.rendering.animations,
  })

  await dialog
    .getByRole("button", { name: golden.scenes.sorozatRendbenKerdes.cancel })
    .click()
  await page.getByRole("button", { name: "Teljes képernyő", exact: true }).click()
  await scrollCardAndAncestorsToTop(ui.picture)
  await expect(
    page.getByRole("button", { name: /Kilépés a teljes képernyőből/ })
  ).toBeVisible()

  await expect(
    ui.detail.getByText(golden.scenes.sorozatRendbenKerdes.markNote, {
      exact: true,
    })
  ).toBeVisible()
  await expect(ui.whole).toHaveValue(
    golden.scenes.sorozatRendbenKerdes.wholeNote
  )

  await page.screenshot({
    path: testInfo.outputPath("sorozat-teljes.png"),
    animations: config.rendering.animations,
  })
})
