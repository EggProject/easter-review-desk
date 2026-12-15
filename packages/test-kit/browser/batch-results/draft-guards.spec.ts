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

const scopes = [
  {
    label: "open frames remain",
    approveInitial: 1,
    activeId: "f-dashboard-1440",
    frameLabel: "Vezérlőpult, 1440 px",
    returnLabel: "Vezérlőpult, 390 px vissza a szerkesztőbe",
  },
  {
    label: "zero open frames",
    approveInitial: 26,
    activeId: "f-dashboard-390",
    frameLabel: "Vezérlőpult, 390 px",
    returnLabel: "Vezérlőpult, 1440 px vissza a szerkesztőbe",
  },
] as const

for (const scope of scopes) {
  for (const kind of [
    "new mark",
    "own mark edit",
    "unsaved whole-picture note",
  ] as const) {
    test(`keeps active frame, draft geometry, verdicts and decisions unchanged during ${kind} when ${scope.label}`, async ({
      page,
      batch,
    }) => {
      const golden = decodeGolden(
        JSON.parse(await readFile(goldenFile, "utf8"))
      )
      await batch.open({ approveInitial: scope.approveInitial })
      const ui = editor(page)
      await expect(ui.frame).toHaveAttribute("data-frame-id", scope.activeId)

      const returnButton = ui.reviewed
        .getByRole("button", { name: scope.returnLabel })
        .first()
      const restOk = ui.restOk
      const closeButton = ui.close

      await expect(returnButton).not.toHaveAttribute("aria-disabled", "true")
      if (scope.approveInitial === 1) {
        await expect(restOk).not.toHaveAttribute("aria-disabled", "true")
      } else {
        await expect(closeButton).toBeEnabled()
      }

      let field: Locator
      let geometry: Locator
      if (kind === "new mark") {
        await ui.change.click()
        await drag(page, ui.picture)
        field = ui.mark
        geometry = ui.draft
      } else if (kind === "own mark edit") {
        await saveMark(page, initialMarkText)
        if (scope.approveInitial === 26) {
          await expect(closeButton).toBeEnabled()
        }
        await ui.detail
          .getByRole("button", { name: "2. jelölés szerkesztése" })
          .click()
        field = ui.detail.getByRole("textbox", { name: "A 2. jelölés szövege" })
        geometry = ui.detail.getByRole("button", {
          name: `2. jelölés, ${scope.frameLabel}`,
        })
      } else {
        await saveMark(page, initialMarkText)
        if (scope.approveInitial === 26) {
          await expect(closeButton).toBeEnabled()
        }
        field = ui.whole
        geometry = ui.detail.getByRole("button", {
          name: `2. jelölés, ${scope.frameLabel}`,
        })
      }

      await field.fill(draftText)
      const baseline = await batch.read()
      const originalRect = await overlayGeometry(geometry)
      for (const value of Object.values(originalRect)) expect(value).not.toBe("")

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
        await expect(ui.frame).toHaveAttribute("data-frame-id", scope.activeId)
        await expect(field).toHaveValue(draftText)
        expect(await overlayGeometry(geometry)).toStrictEqual(originalRect)
        expect(await batch.read()).toStrictEqual(baseline)
      }

      for (const control of [returnButton, restOk]) {
        await clickWithMouse(page, control)
        await checkUnchanged()

        await control.focus()
        await expect(control).toBeFocused()
        for (const key of ["Enter", "Space"]) {
          await expect(control).toBeFocused()
          await page.keyboard.press(key)
          await checkUnchanged()
        }
      }

      // Native disabled Close must stay unreachable by Tab and focus, and send no finish request.
      let finishRequests = 0
      page.on("request", (request) => {
        if (request.url().endsWith("/frames/finish")) finishRequests++
      })
      await clickWithMouse(page, closeButton)
      await checkUnchanged()

      await restOk.focus()
      await expect(restOk).toBeFocused()
      await page.keyboard.press("Tab")
      await expect(closeButton).not.toBeFocused()
      // Return focus to the aria-disabled button so programmatic focus/key attempts on Close cannot activate another control.
      await restOk.focus()
      await expect(restOk).toBeFocused()
      await closeButton.focus()
      await expect(closeButton).not.toBeFocused()
      for (const key of ["Enter", "Space"]) {
        await page.keyboard.press(key)
        await checkUnchanged()
      }
      expect(finishRequests).toBe(0)
    })
  }
}

test("surfaces red refusal toast when closing fails and leaves decisions unchanged", async ({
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
  const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(errorToast).toBeVisible()
  await expect(errorToast).toContainText("A döntés nem mentődött")
  await expect(errorToast).toContainText(/unreviewed/)
  expect(await batch.read()).toStrictEqual(before)
})

test("surfaces red refusal toast when bulk approval fails and leaves remaining frames unchanged", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 24 })
  const ui = editor(page)
  const before = await batch.read()

  await page.route(
    "**/api/reviews/*/frames/*",
    async (route) => {
      if (route.request().method() !== "PATCH") {
        await route.continue()
        return
      }
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ _tag: "Refused", reason: "already-decided" }),
      })
    },
    { times: 1 }
  )

  await ui.restOk.click()
  const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(errorToast).toBeVisible()
  await expect(errorToast).toContainText("Nem sikerült menteni")
  await expect(errorToast).toContainText(/already-decided/)
  expect(await batch.read()).toStrictEqual(before)
})

test("locks editor fields, write controls, and A/X shortcuts while bulk approval is in flight", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 24 })
  const ui = editor(page)

  let patchIntercepted: (() => void) | undefined
  const patchSeen = new Promise<void>((resolve) => {
    patchIntercepted = resolve
  })
  let releasePatch: (() => void) | undefined
  const patchGate = new Promise<void>((resolve) => {
    releasePatch = resolve
  })
  let patchRequests = 0

  await page.route("**/api/reviews/*/frames/*", async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.fallback()
      return
    }
    patchRequests++
    if (patchRequests === 1) {
      patchIntercepted?.()
      await patchGate
    }
    await route.fallback()
  })

  await ui.restOk.click()
  await patchSeen

  await expect(ui.ok).toBeDisabled()
  await expect(ui.change).toBeDisabled()
  await expect(ui.whole).toBeDisabled()
  await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
  await expect(ui.close).toBeDisabled()

  await page.keyboard.press("x")
  await expect(ui.mark).toHaveCount(0)
  await page.keyboard.press("a")
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  expect(patchRequests).toBe(1)

  releasePatch?.()
  await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
  await expect(ui.whole).toBeEnabled()
  const after = await batch.read()
  expect(after.frames.filter((frame) => frame.verdict === "ok")).toHaveLength(26)
})
