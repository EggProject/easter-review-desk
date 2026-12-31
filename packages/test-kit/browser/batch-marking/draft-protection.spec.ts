import { config as shared } from "@easter-review-desk/browser-harness/config"
import { expect, type Locator, type Page } from "@playwright/test"
import { drag, editor, overlayGeometry, saveMark, saveNote } from "./editor.ts"
import { firstId, markText, nextId, noteText, test } from "./fixture.ts"

test.use({ viewport: { width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight } })

async function clickWithMouse(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  if (!box) throw new Error("Missing control bounds")
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

for (const kind of ["new mark", "own mark edit", "unsaved whole-picture note"] as const) {
  test(`keeps the active frame, geometry and stored decisions during ${kind}`, async ({ page, batch }) => {
    await batch.open()
    const ui = editor(page)
    let field: Locator
    let geometry: Locator
    if (kind === "new mark") {
      await ui.change.click()
      await drag(page, ui.picture)
      field = ui.mark
      geometry = ui.draft
    } else if (kind === "own mark edit") {
      await saveMark(page, markText)
      await ui.detail.getByRole("button", { name: "2. jelölés szerkesztése" }).click()
      field = ui.detail.getByRole("textbox", { name: "A 2. jelölés szövege" })
      geometry = ui.detail.getByRole("button", { name: "2. jelölés, Vezérlőpult, 390 px" })
    } else {
      await saveMark(page, markText)
      field = ui.whole
      geometry = ui.detail.getByRole("button", { name: "2. jelölés, Vezérlőpult, 390 px" })
    }
    await field.fill(noteText)
    const baseline = await batch.read()
    const original = await overlayGeometry(geometry)
    for (const value of Object.values(original)) expect(value).not.toBe("")
    const check = async () => {
      await expect(ui.frame).toHaveAttribute("data-frame-id", firstId)
      await expect(field).toHaveValue(noteText)
      const current = await overlayGeometry(geometry)
      expect(current.left).toBe(original.left)
      expect(current.top).toBe(original.top)
      expect(current.width).toBe(original.width)
      expect(current.height).toBe(original.height)
      expect(await batch.read()).toStrictEqual(baseline)
      await expect(page.getByRole("alertdialog")).toHaveCount(0)
    }
    for (const key of ["a", "ArrowRight", "ArrowLeft"]) {
      await ui.detail.focus()
      await page.keyboard.press(key)
      await check()
    }
    const list = page.locator("[data-batch-list]")
    const other = list.getByRole("button", { name: "Vezérlőpult, 1440 px kiválasztása" })
    await expect(other).toHaveCSS("opacity", "0.5")
    await expect(other).toHaveAttribute("aria-disabled", "true")
    await clickWithMouse(page, other)
    await check()
    await list.getByRole("button", { name: "Vezérlőpult, 390 px kiválasztása" }).focus()
    await page.keyboard.press("Tab")
    await expect(other).toBeFocused()
    await page.keyboard.press("Enter")
    await check()

    const filters = page.getByRole("group", { name: "Képszélesség" })
    await expect(filters.getByRole("button")).toHaveCount(3)
    for (const label of ["Mind", "390 px", "1440 px"]) {
      const filter = filters.getByRole("button", { name: label, exact: true })
      await expect(filter).toBeVisible()
      await expect(filter).toBeDisabled()
      await expect(filter).toHaveCSS("opacity", "0.5")
      await clickWithMouse(page, filter)
      await check()
      await ui.detail.focus()
      await filter.focus()
      for (const key of ["Enter", "Space"]) {
        await page.keyboard.press(key)
        await check()
      }
    }
  })
}

test("keeps navigation free for a whitespace-only whole-picture note", async ({ page, batch }) => {
  await batch.open()
  const ui = editor(page)
  const before = await batch.read()
  await ui.whole.pressSequentially("   ")
  await ui.detail.focus()
  await page.keyboard.press("ArrowRight")
  await expect(ui.frame).toHaveAttribute("data-frame-id", nextId)
  expect(await batch.read()).toStrictEqual(before)
})

test("keeps an appended space available when extending a saved whole-picture note", async ({ page, batch }) => {
  await batch.open()
  await saveNote(page, noteText)
  const ui = editor(page)
  const save = ui.detail.getByRole("button", { name: "Megjegyzés mentése" })
  await ui.whole.press("End")
  await ui.whole.press("Space")
  await expect(ui.whole).toHaveValue(`${noteText} `)
  await expect(save).toBeDisabled()
  await expect(ui.ok).toBeEnabled()
  const suffix = "Új mondat."
  await page.keyboard.insertText(suffix)
  const extended = `${noteText} ${suffix}`
  await expect(ui.whole).toHaveValue(extended)
  await save.click()
  await expect(save).toBeDisabled()
  await expect(ui.ok).toBeEnabled()
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
  expect((await batch.read()).frames.find((frame) => frame.id === firstId)?.note).toBe(extended)
})
