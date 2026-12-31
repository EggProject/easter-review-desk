import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { expect, type Page } from "@playwright/test"
import {
  clickWithMouse,
  drag,
  editor,
  overlayGeometry,
  saveMark,
  saveNote,
} from "./editor.ts"
import { evidence, test } from "./fixture.ts"

test.use({ viewport: { width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight }, colorScheme: shared.rendering.colorScheme })

async function holdPicture(page: Page, src: string) {
  const release = Promise.withResolvers<undefined>()
  await page.route((url) => url.pathname === src, async (route) => {
    await release.promise
    await route.continue()
  })
  return () => { release.resolve(undefined) }
}

test("handles the edit shortcut the instant the button becomes enabled", async ({ page, batch }) => {
  const first = (await batch.review()).frames[0]
  const release = await holdPicture(page, first.shot.src)
  const opening = batch.open()
  const ui = editor(page)
  try {
    await expect(ui.change).toBeDisabled()
    await ui.change.evaluate((button) => {
      const observer = new MutationObserver(() => {
        if (button.matches(":disabled")) return
        observer.disconnect()
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true, cancelable: true }))
      })
      observer.observe(button, { attributes: true, attributeFilter: ["disabled"] })
    })
  } finally {
    release()
    await opening
  }
  await expect(ui.change).toBeVisible()
  await expect(ui.mark).toBeFocused()
})

test("enables the first verdict after the picture loads and moves only that frame to reviewed", async ({ page, batch }) => {
  const first = (await batch.review()).frames[0]
  const release = await holdPicture(page, first.shot.src)
  const opening = batch.open()
  const ui = editor(page)
  try {
    await expect(ui.reviewedHeading).toHaveText("Átnézett képek (0)")
    await expect(ui.reviewed.getByText("Még nincs átnézett kép.")).toBeVisible()
    await expect(page.getByText("26 kép vár átnézésre")).toBeVisible()
    const decision = page.getByRole("tabpanel", { name: "Döntés" })
    await expect(decision.getByText("0 / 26 átnézve, 0 változtatás")).toBeVisible()
    await expect(ui.close).toBeDisabled()
    const close = await ui.close.boundingBox()
    const heading = await ui.reviewedHeading.boundingBox()
    if (!close || !heading) throw new Error("Missing batch summary controls")
    expect(close.y + close.height).toBeLessThanOrEqual(heading.y + 1)
    await clickWithMouse(page, ui.close)
    expect((await batch.read()).decisions).toHaveLength(0)

    await expect(ui.ok).toBeDisabled()
    await expect(ui.change).toBeDisabled()
    await page.keyboard.press("a")
    expect((await batch.read()).frames[0].verdict).toBeUndefined()
    release()
    await opening
    await expect(ui.ok).toBeEnabled()
    await expect(ui.change).toBeEnabled()
    const saved = page.waitForResponse((response) =>
      response.request().method() === "PATCH" &&
      new URL(response.url()).pathname === `/api/reviews/${batch.id}/frames/${first.id}`
    )
    await ui.ok.click()
    expect((await saved).ok()).toBe(true)
  } finally {
    release()
    await opening
  }

  await expect(ui.reviewedHeading).toHaveText("Átnézett képek (1)")
  const row = ui.reviewed.getByRole("listitem")
  await expect(row).toHaveCount(1)
  await expect(row).toContainText("Vezérlőpult · 390 px")
  await expect(row.locator("[data-slot='badge']")).toHaveText("Rendben")
  await expect(row.locator("img")).toBeVisible()
  expect((await batch.read()).frames.filter((frame) => frame.verdict === "ok").map((frame) => frame.id)).toEqual([first.id])
})

test("blocks close when exactly one picture remains unreviewed and unlocks at zero", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 25 })
  const ui = editor(page)

  await expect(ui.reviewedHeading).toHaveText("Átnézett képek (25)")
  await expect(page.getByText("1 kép vár átnézésre")).toBeVisible()
  await expect(ui.close).toBeDisabled()

  await clickWithMouse(page, ui.close)
  await ui.close.focus()
  await expect(ui.close).not.toBeFocused()
  await page.keyboard.press("Enter")
  const beforeLast = await batch.read()
  expect(beforeLast.decisions).toHaveLength(0)
  expect(beforeLast.status).toBe("waiting-user")

  await ui.ok.click()
  await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
  await expect(ui.close).toBeEnabled()
})

const firstChangeNote = "A gombok mobilon lelógva jelennek meg."
const secondMarkNote = "A keret jobb széle kilóg."
const secondChangeNote = "A Leírás mező túl széles."

test("marks two changes, moves them on step, zooms the thumbnail and reopens the 1440px picture from the 390px filter", async ({
  page,
  batch,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.tallHeight })
  await batch.open()
  const ui = editor(page)

  // Rate the first four pictures ok so Termék szerkesztése (390 px) is next in the editor.
  for (let step = 0; step < 4; step++) {
    await ui.ok.click()
  }
  await expect(ui.frame).toHaveAttribute("data-frame-id", "f-product-edit-390")

  await saveNote(page, firstChangeNote)
  await expect(ui.verdict).toHaveText("Változtatás kell")
  // Selected changed frame stays in the left column until moving on.
  await expect(
    ui.list.getByRole("button", {
      name: "Termék szerkesztése, 390 px kiválasztása",
    })
  ).toHaveCount(1)

  await page.keyboard.press("ArrowRight")
  await expect(ui.frame).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await expect(
    ui.list.getByRole("button", {
      name: "Termék szerkesztése, 390 px kiválasztása",
    })
  ).toHaveCount(0)

  const firstChangeRow = ui.reviewed
    .getByRole("listitem")
    .filter({ hasText: "Termék szerkesztése · 390 px" })
  await expect(firstChangeRow).toHaveCount(1)
  await expect(firstChangeRow.locator("[data-slot='badge']")).toHaveText(
    "Változtatás kell"
  )
  await expect(firstChangeRow).toContainText(firstChangeNote)
  await expect(firstChangeRow.locator("img")).toBeVisible()

  await saveMark(page, secondMarkNote)
  await saveNote(page, secondChangeNote)
  await expect(
    ui.list.getByRole("button", {
      name: "Termék szerkesztése, 1440 px kiválasztása",
    })
  ).toHaveCount(1)

  await page.keyboard.press("ArrowRight")
  await expect(ui.frame).toHaveAttribute("data-frame-id", "f-orders-390")
  await expect(
    ui.list.getByRole("button", {
      name: "Termék szerkesztése, 1440 px kiválasztása",
    })
  ).toHaveCount(0)

  const secondChangeRow = ui.reviewed
    .getByRole("listitem")
    .filter({ hasText: "Termék szerkesztése · 1440 px" })
  await expect(secondChangeRow).toHaveCount(1)
  await expect(secondChangeRow.locator("[data-slot='badge']")).toHaveText(
    "Változtatás kell"
  )
  await expect(secondChangeRow).toContainText(secondChangeNote)

  // Zoom the row thumbnail and verify the dialog matches the stored frame source and enlarges it.
  const beforeZoom = await batch.read()
  const zoomedFrame = beforeZoom.frames.find(
    (frame) => frame.id === "f-product-edit-1440"
  )
  expect(zoomedFrame?.shot.src).toBeTruthy()
  const thumbImg = secondChangeRow.locator("img")
  await expect(thumbImg).toHaveAttribute("src", zoomedFrame?.shot.src ?? "")
  expect(await rendered(thumbImg, () =>
      thumbImg.evaluate(
        (img) =>
          img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0
      ), matches(true)))
    .toBe(true)
  const thumbBox = await thumbImg.boundingBox()

  await secondChangeRow
    .getByRole("button", { name: "Termék szerkesztése, 1440 px nagyítása" })
    .click()
  const dialog = page.getByRole("dialog", {
    name: "Termék szerkesztése, 1440 px",
  })
  await expect(dialog).toBeVisible()
  const dialogImg = dialog.locator("img")
  await expect(dialogImg).toHaveAttribute("src", zoomedFrame?.shot.src ?? "")
  expect(await rendered(dialogImg, () =>
      dialogImg.evaluate(
        (img) =>
          img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0
      ), matches(true)))
    .toBe(true)
  const dialogBox = await dialogImg.boundingBox()
  expect(thumbBox && dialogBox).toBeTruthy()
  if (thumbBox && dialogBox) {
    expect(dialogBox.width).toBeGreaterThan(thumbBox.width)
    expect(dialogBox.height).toBeGreaterThan(thumbBox.height)
  }
  await evidence(page, "batch-reviewed")
  await dialog.getByRole("button", { name: "Bezárás" }).click()
  await expect(dialog).toHaveCount(0)

  // Return the 1440 px picture from a 390 px filter at 1400 px width.
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.desktopHeight })
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  await expect(
    page.getByRole("button", { name: "390 px", exact: true })
  ).toHaveAttribute("aria-pressed", "true")
  await secondChangeRow
    .getByRole("button", {
      name: "Termék szerkesztése, 1440 px vissza a szerkesztőbe",
    })
    .click()
  await expect(
    page.getByRole("button", { name: "Mind", exact: true })
  ).toHaveAttribute("aria-pressed", "true")
  await expect(ui.frame).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await expect(ui.whole).toHaveValue(secondChangeNote)
  await expect(ui.whole).toBeEditable()
  await expect(ui.detail.getByText(secondMarkNote, { exact: true })).toBeVisible()
  const reopenedMarker = ui.detail.getByRole("button", {
    name: "2. jelölés, Termék szerkesztése, 1440 px",
  })
  await expect(reopenedMarker).toBeVisible()
  expect(await overlayGeometry(reopenedMarker)).toStrictEqual({
    left: "10%",
    top: "55%",
    width: "80%",
    height: "20%",
  })
  await evidence(page, "batch-reopened")

  // Open the mark editor to verify the saved mark text stays editable after reopening.
  await ui.detail.getByRole("button", { name: "2. jelölés szerkesztése" }).click()
  const editMarkField = ui.detail.getByRole("textbox", {
    name: "A 2. jelölés szövege",
  })
  await expect(editMarkField).toHaveValue(secondMarkNote)
  await expect(editMarkField).toBeEditable()
  await expect(reopenedMarker).toBeVisible()
  expect(await overlayGeometry(reopenedMarker)).toStrictEqual({
    left: "10%",
    top: "55%",
    width: "80%",
    height: "20%",
  })
  await ui.detail.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(editMarkField).toHaveCount(0)
})

test("accepts remaining frames, closes with one decision and reopens both saved changes", async ({ page, batch }) => {
  await batch.open({ approveInitial: 4 })
  const ui = editor(page)
  await expect(ui.frame).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await saveNote(page, firstChangeNote)
  await page.keyboard.press("ArrowRight")
  await expect(ui.frame).toHaveAttribute("data-frame-id", "f-product-edit-1440")
  await saveMark(page, secondMarkNote)
  await saveNote(page, secondChangeNote)
  await expect(ui.verdict).toHaveText("Változtatás kell")

  await ui.restOk.click()
  // The pending control stays locked until the last frame update has been applied.
  expect(await rendered(page, () => ui.close.isEnabled(), matches(true))).toBe(true)
  await expect(
    page
      .getByRole("tabpanel", { name: "Döntés" })
      .getByText("26 / 26 átnézve, 2 változtatás")
  ).toBeVisible()
  await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
  await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
  await expect(ui.close).toBeEnabled()

  const beforeClose = await batch.read()
  expect(
    beforeClose.frames.filter((frame) => frame.verdict === "ok")
  ).toHaveLength(24)
  expect(
    beforeClose.frames.filter((frame) => frame.verdict === "change")
  ).toHaveLength(2)
  expect(
    beforeClose.frames.filter((frame) => frame.verdict === undefined)
  ).toHaveLength(0)
  expect(
    beforeClose.frames.find((frame) => frame.id === "f-product-edit-390")
  ).toMatchObject({ verdict: "change", note: firstChangeNote })
  expect(
    beforeClose.frames.find((frame) => frame.id === "f-product-edit-1440")
  ).toMatchObject({ verdict: "change", note: secondChangeNote })
  for (const frame of beforeClose.frames) {
    if (
      frame.id !== "f-product-edit-390" &&
      frame.id !== "f-product-edit-1440"
    ) {
      expect(frame.verdict).toBe("ok")
      expect(frame.note).toBeUndefined()
    }
  }
  expect(beforeClose.decisions).toHaveLength(0)

  await ui.close.click()
  await expect(
    page
      .locator('[data-slot="toast"]')
      .getByText(/24 rendben, 2 változtatás kell/)
  ).toBeVisible()

  expect(await rendered(page, async () => (await batch.read()).decisions.length, matches(1))).toBe(1)
  const closedState = await batch.read()
  expect(closedState.status).toBe("waiting-agent")
  expect(closedState.frames).toStrictEqual(beforeClose.frames)
  expect(closedState.decisions).toHaveLength(1)
  expect(closedState.decisions[0]?.outcome).toBe("accepted-with-changes")
  expect(closedState.decisions[0]?.optionLabel).toBe("")
  expect(closedState.decisions[0]?.note).toBe("")
  expect(closedState.decisions[0]?.batch).toStrictEqual({
    ok: 24,
    change: 2,
    notes: [
      { page: "Termék szerkesztése", width: 390, text: firstChangeNote },
      { page: "Termék szerkesztése", width: 1440, text: secondChangeNote },
      { page: "Termék szerkesztése", width: 1440, mark: 2, text: secondMarkNote },
    ],
  })

  // Reopen the closed batch from the inbox Mind filter to verify the decision result view.
  await page.getByRole("button", { name: "Mind", exact: true }).click()
  await page.getByRole("button", { name: /Megnyitás/ }).click()
  await expect(ui.frame).toBeVisible()
  await expect(ui.reviewedHeading).toHaveCount(0)
  await expect(ui.restOk).toHaveCount(0)
  await expect(ui.close).toHaveCount(0)
  await expect(page.getByText("Elfogadva változtatással")).toBeVisible()
  await expect(
    page.getByText("24 rendben, 2 változtatás kell", { exact: true })
  ).toBeVisible()
  await expect(page.getByText(firstChangeNote)).toBeVisible()
  await expect(page.getByText(secondChangeNote)).toBeVisible()
  await evidence(page, "batch-result")
})

test("scrolls the live reviewed list independently at 1400 x 1300 and prevents replacement during unsaved mark", async ({
  page,
  batch,
}) => {
  await page.setViewportSize({ width: shared.scenarios.desktopWidth, height: shared.scenarios.tallHeight })
  await batch.open({ approveInitial: 12 })
  const ui = editor(page)

  // Add enough marks on the active frame so all three columns overflow at 1400 x 1300.
  for (let index = 1; index <= 6; index++) {
    await saveMark(page, `Jelölés ${String(index)}`)
  }
  await ui.change.click()
  await drag(page, ui.picture)
  await ui.mark.fill("Félkész piszkozat")

  const scrollTops = () =>
    page.evaluate(() => {
      const listVp = document.querySelector(
        "[data-batch-list] [data-slot='scroll-area-viewport']"
      )
      const editorVp = document
        .querySelector("[data-batch-detail]")
        ?.closest("[data-slot='scroll-area-viewport']")
      const reviewedVp = document
        .querySelector("[role='tabpanel']")
        ?.closest("[data-slot='scroll-area-viewport']")
      return {
        list: listVp instanceof HTMLElement ? listVp.scrollTop : -1,
        editor: editorVp instanceof HTMLElement ? editorVp.scrollTop : -1,
        reviewed: reviewedVp instanceof HTMLElement ? reviewedVp.scrollTop : -1,
      }
    })

  // Scroll the left list and middle editor first, then wheel only the reviewed list.
  await ui.list.hover()
  await page.mouse.wheel(0, 120)
  expect(await rendered(page, async () => (await scrollTops()).list, value => value > 0)).toBeGreaterThan(0)

  await ui.detail.hover()
  await page.mouse.wheel(0, 120)
  expect(await rendered(page, async () => (await scrollTops()).editor, value => value > 0)).toBeGreaterThan(0)

  const beforeReviewedWheel = await scrollTops()
  await ui.reviewed.hover()
  await page.mouse.wheel(0, 240)
  expect(await rendered(page, async () => (await scrollTops()).reviewed, value => value > beforeReviewedWheel.reviewed))
    .toBeGreaterThan(beforeReviewedWheel.reviewed)

  const afterReviewedWheel = await scrollTops()
  expect(afterReviewedWheel.list).toBe(beforeReviewedWheel.list)
  expect(afterReviewedWheel.editor).toBe(beforeReviewedWheel.editor)

  // Unsaved mark blocks A többi rendben without replacing the editor or saving a decision.
  const activeBefore = await ui.frame.getAttribute("data-frame-id")
  const stateBefore = await batch.read()
  await clickWithMouse(page, ui.restOk)
  await clickWithMouse(page, ui.close)
  await expect(ui.frame).toHaveAttribute("data-frame-id", activeBefore ?? "")
  await expect(ui.mark).toHaveValue("Félkész piszkozat")
  expect(await batch.read()).toStrictEqual(stateBefore)

  // Approve remaining frames so Close starts enabled, then verify an unsaved mark blocks Close directly.
  await ui.detail.getByRole("button", { name: "Mégse", exact: true }).click()
  await ui.restOk.click()
  // The pending control stays locked until the last frame update has been applied.
  expect(await rendered(page, () => ui.close.isEnabled(), matches(true))).toBe(true)
  await expect(ui.close).toBeEnabled()

  await ui.change.click()
  await drag(page, ui.picture)
  await ui.mark.fill("Zárás előtti piszkozat")
  await expect(ui.close).toBeDisabled()
  const stateWithAllRated = await batch.read()
  await clickWithMouse(page, ui.close)
  await expect(ui.frame).toHaveAttribute("data-frame-id", activeBefore ?? "")
  await expect(ui.mark).toHaveValue("Zárás előtti piszkozat")
  expect(await batch.read()).toStrictEqual(stateWithAllRated)
})
