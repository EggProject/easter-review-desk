import { readFile } from "node:fs/promises"
import { expect } from "@playwright/test"
import {
  drag,
  editor,
  overlayGeometry,
  saveMark,
  saveNote,
  scrollCardAndAncestorsToTop,
} from "./editor.ts"
import { test } from "./fixture.ts"
import { decodeGolden, goldenFile } from "./golden.ts"

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" })

test("matches 1440 x 900 DPR 2 sorozat and reopening first reviewed row preserving state", async ({
  page,
  batch,
}) => {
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

  await page.keyboard.press("a")
  await expect(ui.frame).toHaveAttribute(
    "data-frame-id",
    golden.scenes.sorozat.secondOpenId
  )

  await page.keyboard.press("x")
  await drag(page, ui.picture)
  await ui.mark.fill(golden.scenes.sorozat.markNote)
  await ui.save.click()
  await expect(ui.detail).toBeFocused()

  await expect(
    ui.detail.getByText(golden.scenes.sorozat.markNote, { exact: true })
  ).toBeVisible()
  const savedMarker = ui.detail.getByRole("button", {
    name: "2. jelölés, Termék szerkesztése, 1440 px",
  })
  expect(await overlayGeometry(savedMarker)).toStrictEqual(
    golden.scenes.sorozat.rect
  )

  // Reopen the review preserving state, click the first Vissza a szerkesztőbe, and scroll to top.
  await page.getByRole("button", { name: "Vissza", exact: true }).click()
  await page.getByRole("button", { name: /Megnyitás/ }).click()
  await expect(ui.frame).toBeVisible()

  await ui.reviewed
    .getByRole("button", { name: /vissza a szerkesztőbe/ })
    .first()
    .click()
  await scrollCardAndAncestorsToTop(ui.detail)

  await expect(ui.frame).toHaveAttribute(
    "data-frame-id",
    golden.scenes.sorozat.reopenedId
  )
  await expect(ui.detail.getByText(golden.agentNote, { exact: true })).toBeVisible()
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
})

test("matches 1440 x 900 DPR 2 sorozat-atnezett green ellipse mark and independent whole-picture note", async ({
  page,
  batch,
}) => {
  const golden = decodeGolden(JSON.parse(await readFile(goldenFile, "utf8")))
  await batch.open({ approveInitial: 4 })
  const ui = editor(page)

  await page.keyboard.press("x")
  await ui.colors
    .getByRole("button", { name: golden.scenes.sorozatAtnezett.color })
    .click()
  await ui.detail
    .getByRole("button", { name: golden.scenes.sorozatAtnezett.shape })
    .click()
  await drag(page, ui.picture, { x: 0.15, y: 0.5 }, { x: 0.85, y: 0.8 })
  await ui.mark.fill(golden.scenes.sorozatAtnezett.markNote)
  await ui.save.click()

  await saveNote(page, golden.scenes.sorozatAtnezett.wholeNote)
  await ui.whole.scrollIntoViewIfNeeded()

  await expect(ui.reviewedHeading).toHaveText("Átnézett képek (5)")
  await expect(
    ui.detail.getByText(golden.scenes.sorozatAtnezett.markNote, { exact: true })
  ).toBeVisible()
  await expect(ui.whole).toHaveValue(golden.scenes.sorozatAtnezett.wholeNote)
})

test("matches 1440 x 900 DPR 2 sorozat-rendben-kerdes and full-screen note preservation", async ({
  page,
  batch,
}) => {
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

  await dialog
    .getByRole("button", { name: golden.scenes.sorozatRendbenKerdes.cancel })
    .click()
  await page.getByRole("button", { name: "Teljes képernyő", exact: true }).click()
  await scrollCardAndAncestorsToTop(ui.picture)

  await expect(
    ui.detail.getByText(golden.scenes.sorozatRendbenKerdes.markNote, {
      exact: true,
    })
  ).toBeVisible()
  await expect(ui.whole).toHaveValue(
    golden.scenes.sorozatRendbenKerdes.wholeNote
  )
})
