import { readFile } from "node:fs/promises"
import { expect, type Locator } from "@playwright/test"
import {
  clickWithMouse,
  drag,
  editor,
  overlayGeometry,
  saveMark,
} from "./editor.ts"
import { test } from "./fixture.ts"
import { decodeGolden, goldenFile } from "./golden.ts"

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" })

const draftText = "Félkész jegyzet."
const initialMarkText = "Első mentett jelölés."

for (const kind of [
  "new mark",
  "own mark edit",
  "unsaved whole-picture note",
] as const) {
  test(`keeps active frame, draft geometry, verdicts and decisions unchanged during ${kind}`, async ({
    page,
    batch,
  }) => {
    const golden = decodeGolden(
      JSON.parse(await readFile(goldenFile, "utf8"))
    )
    // Approve frame 0 first so the reviewed list has an active "Vissza a szerkesztőbe" button.
    await batch.open({ approveInitial: 1 })
    const ui = editor(page)
    const activeId = "f-dashboard-1440"
    await expect(ui.frame).toHaveAttribute("data-frame-id", activeId)

    let field: Locator
    let geometry: Locator
    if (kind === "new mark") {
      await ui.change.click()
      await drag(page, ui.picture)
      field = ui.mark
      geometry = ui.draft
    } else if (kind === "own mark edit") {
      await saveMark(page, initialMarkText)
      await ui.detail
        .getByRole("button", { name: "2. jelölés szerkesztése" })
        .click()
      field = ui.detail.getByRole("textbox", { name: "A 2. jelölés szövege" })
      geometry = ui.detail.getByRole("button", {
        name: "2. jelölés, Vezérlőpult, 1440 px",
      })
    } else {
      await saveMark(page, initialMarkText)
      field = ui.whole
      geometry = ui.detail.getByRole("button", {
        name: "2. jelölés, Vezérlőpult, 1440 px",
      })
    }

    await field.fill(draftText)
    const baseline = await batch.read()
    const originalRect = await overlayGeometry(geometry)
    for (const value of Object.values(originalRect)) expect(value).not.toBe("")

    const returnButton = ui.reviewed
      .getByRole("button", {
        name: "Vezérlőpult, 390 px vissza a szerkesztőbe",
      })
      .first()
    const restOk = ui.restOk
    const closeButton = ui.close

    // Match prototype disabled DOM state and visual dimming for all three controls.
    await expect(returnButton).toBeVisible()
    await expect(returnButton).toHaveAttribute(
      golden.controls.returnButton.disabledAttr,
      golden.controls.returnButton.disabledValue ?? "true"
    )
    await expect(returnButton).toHaveCSS(
      "opacity",
      golden.controls.returnButton.opacity
    )

    await expect(restOk).toBeVisible()
    await expect(restOk).toHaveAttribute(
      golden.controls.remainingButton.disabledAttr,
      golden.controls.remainingButton.disabledValue ?? "true"
    )
    await expect(restOk).toHaveCSS(
      "opacity",
      golden.controls.remainingButton.opacity
    )

    await expect(closeButton).toBeVisible()
    await expect(closeButton).toBeDisabled()
    await expect(closeButton).toHaveCSS(
      "opacity",
      golden.controls.closeButton.opacity
    )

    // Keyboard focus must reach "A többi rendben" via Tab even while dimmed/disabled.
    await page.getByRole("tab", { name: "Adatok" }).focus()
    let reached = false
    for (let press = 0; press < 4; press++) {
      await page.keyboard.press("Tab")
      if (await restOk.evaluate((node) => node === document.activeElement)) {
        reached = true
        break
      }
    }
    expect(reached).toBe(true)
    await expect(restOk).toBeFocused()

    const checkUnchanged = async () => {
      await expect(ui.frame).toHaveAttribute("data-frame-id", activeId)
      await expect(field).toHaveValue(draftText)
      expect(await overlayGeometry(geometry)).toStrictEqual(originalRect)
      expect(await batch.read()).toStrictEqual(baseline)
    }

    for (const control of [returnButton, restOk, closeButton]) {
      await clickWithMouse(page, control)
      await checkUnchanged()

      await control.focus()
      for (const key of ["Enter", "Space"]) {
        await page.keyboard.press(key)
        await checkUnchanged()
      }
    }
  })
}

test("surfaces server refusal toast when closing fails and leaves decisions unchanged", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 26 })
  const ui = editor(page)
  const before = await batch.read()

  await page.route(
    "**/api/reviews/*/frames/finish",
    async (route) => {
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ _tag: "Refused", reason: "unreviewed" }),
      })
    },
    { times: 1 }
  )

  await ui.close.click()
  await expect(
    page.locator('[data-slot="toast"]').getByText(/unreviewed/)
  ).toBeVisible()
  expect(await batch.read()).toStrictEqual(before)
})
