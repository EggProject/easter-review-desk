import { config as shared } from "@easter-review-desk/browser-harness/config"
import { suite as scenario } from "./config.ts"
import { expect } from "@playwright/test"
import { colorNames, drag, editor, insideViewport, sampleRect, saveMark, saveNote } from "./editor.ts"
import { agentText, evidence, firstId, markText, nextId, noteText, test } from "./fixture.ts"

test.use({ viewport: { width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight }, colorScheme: shared.rendering.colorScheme })

test("X and the inline actions expose the complete form at 600 CSS pixels", async ({ page, batch }) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: scenario.shortHeight })
  await batch.open()
  const ui = editor(page)
  let writes = 0
  page.on("request", (request) => {
    if (["POST", "PATCH", "DELETE"].includes(request.method())) writes++
  })
  await expect(ui.ok).toHaveClass(/\bbg-primary\b/)
  await expect(ui.ok.locator('kbd[data-slot="kbd"]')).toHaveText("A")
  await expect(ui.change.locator('kbd[data-slot="kbd"]')).toHaveText("X")
  await expect(ui.change).toBeEnabled()
  await page.keyboard.press("x")
  await expect(ui.mark).toBeFocused()
  const cancel = ui.detail.getByRole("button", { name: "Mégse" })
  for (const control of [ui.mark, ui.save, cancel, ...colorNames.map((name) => ui.colors.getByRole("button", { name }))]) {
    await insideViewport(control)
  }
  await ui.mark.fill(markText)
  await expect(ui.save).toBeDisabled()
  await cancel.click()
  await expect(ui.detail).toBeFocused()
  await expect(ui.frame).toHaveAttribute("data-frame-id", firstId)
  expect((await batch.read()).markers.filter((mark) => mark.author === "user")).toHaveLength(0)
  expect(writes).toBe(0)
  await ui.change.click()
  await expect(ui.mark).toBeFocused()
  await expect(ui.mark).toHaveValue("")
  await expect(ui.detail.getByRole("button", { name: "Téglalap" })).toHaveAttribute("aria-pressed", "true")
  await expect(ui.colors.getByRole("button", { name: "Kék" })).toHaveAttribute("aria-pressed", "true")
})

test("draws a yellow circle, saves its text and saves an independent whole-picture note", async ({ page, batch }) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: scenario.expandedHeight })
  await batch.open()
  const ui = editor(page)
  await ui.change.click()
  const circle = ui.detail.getByRole("button", { name: "Kör" })
  const yellow = ui.colors.getByRole("button", { name: "Sárga" })
  await circle.click()
  await yellow.click()
  await expect(circle).toHaveAttribute("aria-pressed", "true")
  for (const name of colorNames)
    await expect(ui.colors.getByRole("button", { name })).toHaveAttribute("aria-pressed", String(name === "Sárga"))
  await drag(page, ui.picture, async () => {
    await insideViewport(ui.preview)
    await expect(ui.preview).toHaveCSS("border-top-left-radius", "50%")
    expect(await ui.preview.evaluate((node) => getComputedStyle(node).outlineColor))
      .toBe(await yellow.locator("span").evaluate((node) => getComputedStyle(node).backgroundColor))
    for (const name of colorNames) await insideViewport(ui.colors.getByRole("button", { name }))
    await evidence(page, "batch-form")
  })
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await expect(ui.save).toBeDisabled()
  await ui.mark.fill("   ")
  await expect(ui.save).toBeDisabled()
  await ui.mark.fill(markText)
  await ui.save.click()
  await expect(ui.detail).toBeFocused()
  await expect(ui.frame).toHaveAttribute("data-frame-id", firstId)
  await expect(ui.verdict).toHaveText("Változtatás kell")
  await expect(ui.detail.getByText(markText, { exact: true })).toBeVisible()
  const own = (await batch.read()).markers.filter((mark) => mark.author === "user")
  expect(own).toHaveLength(1)
  expect(own[0]).toMatchObject({ note: markText, color: "yellow", shape: "ellipse", frameId: firstId })
  await ui.whole.fill(noteText)
  await ui.detail.getByRole("button", { name: "Megjegyzés mentése" }).click()
  await expect(ui.detail.getByRole("button", { name: "Megjegyzés mentése" })).toBeDisabled()
  await expect(ui.whole).toHaveValue(noteText)
  const after = await batch.read()
  expect(after.frames.find((frame) => frame.id === firstId)).toMatchObject({ verdict: "change", note: noteText })
  expect(after.markers.filter((mark) => mark.author === "user")).toStrictEqual(own)
  await ui.whole.scrollIntoViewIfNeeded()
  await evidence(page, "batch-note")
})

for (const key of ["a", "x", "ArrowRight", "ArrowLeft"] as const) {
  test(`immediately uses ${key} after a successful mark save`, async ({ page, batch }) => {
    await batch.open()
    const ui = editor(page)
    if (key === "ArrowLeft") await page.keyboard.press("ArrowRight")
    const active = key === "ArrowLeft" ? nextId : firstId
    await expect(ui.frame).toHaveAttribute("data-frame-id", active)
    await expect(ui.change).toBeEnabled()
    await page.keyboard.press("x")
    await drag(page, ui.picture)
    await ui.mark.fill(markText)
    await ui.save.click()
    await expect(ui.detail).toBeFocused()
    await expect(ui.frame).toHaveAttribute("data-frame-id", active)
    await page.keyboard.press(key)
    if (key === "a") {
      await expect(page.getByRole("alertdialog", { name: "Törlöd a kép 1 jelölését?" })).toBeVisible()
    } else if (key === "x") {
      await expect(ui.mark).toBeFocused()
    } else {
      await expect(ui.frame).toHaveAttribute("data-frame-id", key === "ArrowLeft" ? firstId : nextId)
    }
  })
}

for (const answer of ["Mégse", "Törlöm"]) {
  test(`answers ${answer} for one own mark and a whole-picture note, then steps with arrows`, async ({ page, batch }) => {
    await batch.open()
    await saveMark(page, markText)
    await saveNote(page, noteText)
    const ui = editor(page)
    const before = await batch.read()
    const dialog = page.getByRole("alertdialog", { name: "Törlöd a kép megjegyzését és 1 jelölését?" })
    if (answer === "Mégse") await page.keyboard.press("a")
    else await ui.ok.click()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText("A kép „Rendben” jelzést kap. Az agent jelölései megmaradnak.")).toBeVisible()
    if (answer === "Mégse") await evidence(page, "batch-confirm")
    await dialog.getByRole("button", { name: answer }).click()
    await expect(ui.detail).toBeFocused()
    const after = await batch.read()
    if (answer === "Mégse") {
      expect(after).toStrictEqual(before)
      await expect(ui.frame).toHaveAttribute("data-frame-id", firstId)
      await page.keyboard.press("ArrowRight")
      await expect(ui.frame).toHaveAttribute("data-frame-id", nextId)
    } else {
      await expect(ui.frame).toHaveAttribute("data-frame-id", nextId)
      expect(after.frames.find((frame) => frame.id === firstId)?.verdict).toBe("ok")
      expect(after.frames.find((frame) => frame.id === firstId)?.note).toBeUndefined()
      expect(after.markers).toStrictEqual(before.markers.filter((mark) => mark.author === "agent"))
      expect(after.markers[0]?.note).toBe(agentText)
      await page.keyboard.press("ArrowRight")
      await expect(ui.frame).toHaveAttribute("data-frame-id", "f-products-390")
    }
  })
}

for (const [notes, marks, title] of [
  [true, 0, "Törlöd a kép megjegyzését?"],
  [false, 1, "Törlöd a kép 1 jelölését?"],
  [false, 2, "Törlöd a kép 2 jelölését?"],
] as const) {
  test(`asks only what will be removed: ${title}`, async ({ page, batch }) => {
    await batch.open()
    if (notes) await saveNote(page, noteText)
    for (let index = 0; index < marks; index++) await saveMark(page, `${markText} ${String(index)}`)
    await editor(page).ok.click()
    await expect(page.getByRole("alertdialog", { name: title })).toBeVisible()
  })
}

test("approves an agent-only picture without a question", async ({ page, batch }) => {
  await batch.open()
  const ui = editor(page)
  await ui.ok.click()
  await expect(ui.frame).toHaveAttribute("data-frame-id", nextId)
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  expect((await batch.read()).frames.find((frame) => frame.id === firstId)?.verdict).toBe("ok")
})

test("direct deletion of the last own mark restores the unreviewed picture", async ({ page, batch }) => {
  await batch.open()
  await saveMark(page, markText)
  const ui = editor(page)
  await expect(ui.verdict).toHaveText("Változtatás kell")
  await ui.detail.getByRole("button", { name: "2. jelölés törlése" }).click()
  await expect(ui.detail.getByText(markText, { exact: true })).toHaveCount(0)
  await expect(ui.verdict).toHaveCount(0)
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  const after = await batch.read()
  expect(after.frames.find((frame) => frame.id === firstId)?.verdict).toBeUndefined()
  expect(after.markers.map((mark) => mark.note)).toStrictEqual([agentText])
})

test("full-window form persists the exact rectangle and text on the original frame", async ({ page, batch }) => {
  await batch.open()
  await page.getByRole("button", { name: "Teljes képernyő", exact: true }).click()
  await expect(page.getByRole("button", { name: /Kilépés a teljes képernyőből/ })).toBeVisible()
  const ui = editor(page)
  const id = await ui.frame.getAttribute("data-frame-id")
  expect(id).toBe(firstId)
  await ui.change.click()
  await drag(page, ui.picture)
  await ui.mark.fill(markText)
  await ui.save.click()
  await expect(ui.detail).toBeFocused()
  const persisted = await batch.read()
  const marks = persisted.markers.filter((mark) => mark.frameId === id && mark.author === "user")
  expect(marks).toHaveLength(1)
  expect(marks[0]).toMatchObject({ ...sampleRect, note: markText, shape: "rect" })
})
