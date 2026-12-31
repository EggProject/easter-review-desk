import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config } from "@easter-review-desk/browser-harness/config"
import { readFile } from "node:fs/promises"
import { expect, type Locator, type Page } from "@playwright/test"
import {
  clickWithMouse,
  drag,
  editor,
  overlayGeometry,
  reopenFreshSeries,
  saveMark,
  saveNote,
} from "./editor.ts"
import { test } from "./fixture.ts"
import { decodeGolden, goldenFile } from "./golden.ts"

test.use({ viewport: config.browser.viewport, colorScheme: config.rendering.colorScheme })

const draftText = "Félkész jegyzet."
const initialMarkText = "Első mentett jelölés."

async function expectDestructiveToastIndicator(page: Page, toast: Locator) {
  const destructive = await page.evaluate(() => {
    const probe = document.createElement("span")
    probe.style.color = "var(--destructive)"
    document.body.append(probe)
    const color = getComputedStyle(probe).color
    probe.remove()
    return color
  })
  const indicator = toast.locator('[data-slot="toast-icon"] svg')
  await expect(indicator).toBeVisible()
  expect(await indicator.evaluate((node) => getComputedStyle(node).color)).toBe(
    destructive
  )
}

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
      await expect(closeButton).toHaveAttribute(
        golden.controls.closeButton.disabledAttr,
        golden.controls.closeButton.disabledValue ?? ""
      )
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
      await closeButton.focus()
      await expect(closeButton).not.toBeFocused()
      await checkUnchanged()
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
  await expect(errorToast.locator('[data-slot="toast-description"]')).toHaveText("A lezáráshoz nézd át az összes képet.")
  await expectDestructiveToastIndicator(page, errorToast)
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
        body: JSON.stringify({ _tag: "Refused", reason: "status" }),
      })
    },
    { times: 1 }
  )

  await ui.restOk.click()
  const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(errorToast).toBeVisible()
  await expect(errorToast).toContainText("Nem sikerült menteni")
  await expect(errorToast.locator('[data-slot="toast-description"]')).toHaveText("A tétel jelenlegi állapotában ez a művelet nem végezhető el.")
  await expectDestructiveToastIndicator(page, errorToast)
  expect(await batch.read()).toStrictEqual(before)
})

test("preserves saved picture notes and verdicts across a comments-only update", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 24 })
  const ui = editor(page)

  const savedNote = "Megőrzött képmegjegyzés."
  await saveNote(page, savedNote)
  await expect(ui.verdict).toHaveText("Változtatás kell")

  await page.getByRole("tab", { name: /^Megjegyzések \(/ }).click()
  await page
    .getByRole("textbox", { name: "Új megjegyzés az egész tételhez" })
    .fill("Egész tételre szóló megjegyzés.")
  await page.getByRole("button", { name: "Küldés", exact: true }).click()
  await expect(
    page.getByRole("tab", { name: "Megjegyzések (1)" })
  ).toBeVisible()
  await expect(page.getByText("Egész tételre szóló megjegyzés.")).toBeVisible()

  await page.getByRole("tab", { name: "Döntés" }).click()
  await expect(ui.whole).toHaveValue(savedNote)
  await expect(ui.verdict).toHaveText("Változtatás kell")
  await expect(page.getByText("1 kép vár átnézésre")).toBeVisible()
  await expect(
    page
      .getByRole("tabpanel", { name: "Döntés" })
      .getByText("25 / 26 átnézve, 1 változtatás")
  ).toBeVisible()

  await ui.restOk.click()
  await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
  await ui.close.click()
  expect(await rendered(page, async () => (await batch.read()).decisions.length, matches(1))).toBe(1)
  const stored = await batch.read()
  expect(stored.decisions[0]?.optionLabel).toBe("")
  expect(stored.decisions[0]?.note).toBe("")
  expect(stored.decisions[0]?.batch).toStrictEqual({
    ok: 25,
    change: 1,
    notes: [{ page: "Belépés", width: 390, text: savedNote }],
  })
})

test("locks editor fields, write controls, and A/X shortcuts while preserving comment typing during bulk approval", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 24 })
  const ui = editor(page)

  // Save reviewer work on the active picture so an unblocked A would open a confirmation dialog.
  await saveMark(page, "Mentett jelölés a tömeges jóváhagyás előtt.")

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

  try {
    await ui.restOk.click()
    await patchSeen

    await expect(ui.ok).toBeDisabled()
    await expect(ui.change).toBeDisabled()
    await expect(ui.whole).toBeDisabled()
    await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
    await expect(ui.close).toBeDisabled()
    await expect(
      ui.reviewed.getByRole("button", { name: /vissza a szerkesztőbe/ }).first()
    ).toHaveAttribute("aria-disabled", "true")

    await page.keyboard.press("x")
    await expect(ui.mark).toHaveCount(0)
    await page.keyboard.press("a")
    await expect(page.getByRole("alertdialog")).toHaveCount(0)

    // Typing A and X in the whole-review comment field must stay unaffected while busy.
    await page.getByRole("tab", { name: /^Megjegyzések \(/ }).click()
    const commentField = page.getByRole("textbox", {
      name: "Új megjegyzés az egész tételhez",
    })
    await commentField.focus()
    await page.keyboard.type("ax")
    await expect(commentField).toHaveValue("ax")
    await commentField.fill("")
    await page.getByRole("tab", { name: "Döntés" }).click()

    expect(patchRequests).toBe(1)
  } finally {
    releasePatch?.()
  }

  await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
  await expect(ui.whole).toBeEnabled()
  expect(patchRequests).toBe(1)
  const after = await batch.read()
  expect(after.frames.filter((frame) => frame.verdict === "ok")).toHaveLength(25)
  expect(after.frames.filter((frame) => frame.verdict === "change")).toHaveLength(
    1
  )
})

test("locks editor fields, write controls, and A/X shortcuts while preserving comment typing during pending close", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 25 })
  const ui = editor(page)

  // Save reviewer work on the active picture so an unblocked A would open a confirmation dialog.
  await saveMark(page, "Mentett jelölés a lezárás előtt.")

  let finishIntercepted: (() => void) | undefined
  const finishSeen = new Promise<void>((resolve) => {
    finishIntercepted = resolve
  })
  let releaseFinish: (() => void) | undefined
  const finishGate = new Promise<void>((resolve) => {
    releaseFinish = resolve
  })
  let finishRequests = 0

  await page.route("**/api/reviews/*/frames/finish", async (route) => {
    finishRequests++
    if (finishRequests === 1) {
      finishIntercepted?.()
      await finishGate
    }
    await route.fallback()
  })

  try {
    await ui.close.click()
    await finishSeen

    await expect(ui.ok).toBeDisabled()
    await expect(ui.change).toBeDisabled()
    await expect(ui.whole).toBeDisabled()
    await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
    await expect(ui.close).toBeDisabled()
    await expect(
      ui.reviewed.getByRole("button", { name: /vissza a szerkesztőbe/ }).first()
    ).toHaveAttribute("aria-disabled", "true")

    await page.keyboard.press("x")
    await expect(ui.mark).toHaveCount(0)
    await page.keyboard.press("a")
    await expect(page.getByRole("alertdialog")).toHaveCount(0)

    await page.getByRole("tab", { name: /^Megjegyzések \(/ }).click()
    const commentField = page.getByRole("textbox", {
      name: "Új megjegyzés az egész tételhez",
    })
    await commentField.focus()
    await page.keyboard.type("ax")
    await expect(commentField).toHaveValue("ax")
    await commentField.fill("")
    await page.getByRole("tab", { name: "Döntés" }).click()

    expect(finishRequests).toBe(1)
  } finally {
    releaseFinish?.()
  }

  await expect(
    page.locator('[data-slot="toast"]').getByText(/25 rendben, 1 változtatás kell/)
  ).toBeVisible()
  expect(finishRequests).toBe(1)
  expect((await batch.read()).decisions).toHaveLength(1)
})

test("allows leaving during pending close without a dialog and finishes in background without switching screens on success", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 26 })
  const ui = editor(page)

  let finishIntercepted: (() => void) | undefined
  const finishSeen = new Promise<void>((resolve) => {
    finishIntercepted = resolve
  })
  let releaseFinish: (() => void) | undefined
  const finishGate = new Promise<void>((resolve) => {
    releaseFinish = resolve
  })

  await page.route(
    "**/api/reviews/*/frames/finish",
    async (route) => {
      finishIntercepted?.()
      await finishGate
      await route.fallback()
    },
    { times: 1 }
  )

  try {
    await ui.close.click()
    await finishSeen
    await expect(ui.ok).toBeDisabled()
    await expect(ui.close).toBeDisabled()

    await page.getByRole("button", { name: "Vissza", exact: true }).click()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)

    // Move to a non-inbox screen so any unwanted navigation back to inbox is observable.
    await page.getByRole("button", { name: "Döntések" }).click()
    await expect(page.getByLabel("Útvonal")).toContainText("Döntések")
  } finally {
    releaseFinish?.()
  }

  expect(await rendered(page, async () => (await batch.read()).decisions.length, matches(1))).toBe(1)
  await expect(
    page.locator('[data-slot="toast"]').getByText("Döntés rögzítve")
  ).toBeVisible()
  await expect(page.getByLabel("Útvonal")).toContainText("Döntések")
  await expect(ui.frame).toHaveCount(0)
})

test("navigates after pending close succeeds when the reviewer returned to the series", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 26 })
  const ui = editor(page)

  let finishIntercepted: (() => void) | undefined
  const finishSeen = new Promise<void>((resolve) => {
    finishIntercepted = resolve
  })
  let releaseFinish: (() => void) | undefined
  const finishGate = new Promise<void>((resolve) => {
    releaseFinish = resolve
  })

  await page.route(
    "**/api/reviews/*/frames/finish",
    async (route) => {
      finishIntercepted?.()
      await finishGate
      await route.fallback()
    },
    { times: 1 }
  )

  try {
    await ui.close.click()
    await finishSeen
    await expect(ui.close).toBeDisabled()

    await page.getByRole("button", { name: "Vissza", exact: true }).click()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    await page.getByRole("button", { name: "Döntések" }).click()
    await expect(page.getByLabel("Útvonal")).toContainText("Döntések")

    await page.getByRole("button", { name: "Várakozók" }).click()
    await reopenFreshSeries(page)
    await expect(ui.close).toBeDisabled()
  } finally {
    releaseFinish?.()
  }

  await expect(
    page.getByLabel("Útvonal").locator("[data-slot='breadcrumb-page']")
  ).toHaveText("Várakozók")
  await expect(ui.frame).toHaveCount(0)
  await expect(
    page.locator('[data-slot="toast"]').getByText("Döntés rögzítve")
  ).toBeVisible()
  expect(await rendered(page, async () => (await batch.read()).decisions.length, matches(1))).toBe(1)
})

test("navigates after pending close succeeds when the decision event arrives before the response", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 26, peers: 2 })
  const ui = editor(page)

  let finishFetched: (() => void) | undefined
  const finishProcessed = new Promise<void>((resolve) => {
    finishFetched = resolve
  })
  let releaseFinish: (() => void) | undefined
  const finishGate = new Promise<void>((resolve) => {
    releaseFinish = resolve
  })
  let savedDecision: unknown

  await page.route(
    "**/api/reviews/*/frames/finish",
    async (route) => {
      const path = new URL(route.request().url()).pathname
      const response = await route.fetch({ url: `${batch.apiUrl}${path}` })
      savedDecision = await response.json()
      finishFetched?.()
      await finishGate
      await route.fulfill({ response, json: savedDecision })
    },
    { times: 1 }
  )

  try {
    await ui.close.click()
    await finishProcessed
    await batch.publish({ kind: "decision", decision: savedDecision })

    await expect(ui.close).toHaveCount(0)
    await expect(ui.ok).toHaveCount(0)
    await expect(page.getByText("Elfogadva", { exact: true })).toBeVisible()
    await expect(ui.frame).toBeVisible()
    await expect(
      page.getByLabel("Útvonal").locator("[data-slot='breadcrumb-page']")
    ).toHaveText("Admin oldalak: 13 oldal két szélességben")
  } finally {
    releaseFinish?.()
  }

  await expect(
    page.locator('[data-slot="toast"]').getByText("Döntés rögzítve")
  ).toBeVisible()
  // The order captured at Close keeps the next waiting neighbour as the destination.
  await expect(page.locator('[data-fixture-peer="peer-2"]')).toBeVisible()
  await expect(ui.frame).toHaveCount(0)
  expect(await rendered(page, async () => (await batch.read()).decisions.length, matches(1))).toBe(1)
})

test("removes picture editing controls when a mounted series receives a decision update", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 26 })
  const ui = editor(page)
  const activeId = await ui.frame.getAttribute("data-frame-id")
  await expect(ui.ok).toBeVisible()
  await expect(ui.change).toBeVisible()
  await expect(ui.whole).toBeVisible()

  const draftMark = "Félkész jelölés a lezárás előtt."
  await ui.change.click()
  await drag(page, ui.picture)
  await ui.mark.fill(draftMark)
  await expect(ui.mark).toHaveValue(draftMark)
  await expect(ui.save).toBeEnabled()
  await expect(ui.draft).toBeVisible()

  await batch.publish({
    kind: "decision",
    decision: {
      id: "D-0001",
      reviewId: batch.id,
      reviewTitle: "Admin oldalak: 13 oldal két szélességben",
      issueKey: "SHOP-104",
      sessionId: "s-w22",
      outcome: "accepted",
      optionLabel: "",
      batch: { ok: 26, change: 0, notes: [] },
      note: "",
      at: "2026-12-11T15:30:00.000Z",
    },
  })

  await expect(ui.ok).toHaveCount(0)
  await expect(ui.change).toHaveCount(0)
  await expect(ui.whole).toHaveCount(0)
  await expect(ui.mark).toHaveCount(0)
  await expect(ui.save).toHaveCount(0)
  await expect(ui.draft).toHaveCount(0)
  await expect(ui.close).toHaveCount(0)
  await expect(ui.frame).toHaveAttribute("data-frame-id", activeId ?? "")
  await expect(page.getByText("Elfogadva", { exact: true })).toBeVisible()
  await expect(
    page.getByText("26 rendben, 0 változtatás kell", { exact: true })
  ).toBeVisible()
})

test("allows leaving during pending close without a dialog and shows red error toast on current screen on refusal", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 26 })
  const ui = editor(page)

  let finishIntercepted: (() => void) | undefined
  const finishSeen = new Promise<void>((resolve) => {
    finishIntercepted = resolve
  })
  let releaseFinish: (() => void) | undefined
  const finishGate = new Promise<void>((resolve) => {
    releaseFinish = resolve
  })

  await page.route(
    "**/api/reviews/*/frames/finish",
    async (route) => {
      finishIntercepted?.()
      await finishGate
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ _tag: "Refused", reason: "unreviewed" }),
      })
    },
    { times: 1 }
  )

  try {
    await ui.close.click()
    await finishSeen

    await page.getByRole("button", { name: "Vissza", exact: true }).click()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    await page.getByRole("button", { name: "Döntések" }).click()
    await expect(page.getByLabel("Útvonal")).toContainText("Döntések")
  } finally {
    releaseFinish?.()
  }

  const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(errorToast).toBeVisible()
  await expect(errorToast).toContainText("A döntés nem mentődött")
  await expect(errorToast.locator('[data-slot="toast-description"]')).toHaveText("A lezáráshoz nézd át az összes képet.")
  await expectDestructiveToastIndicator(page, errorToast)
  await expect(page.getByLabel("Útvonal")).toContainText("Döntések")
  expect((await batch.read()).decisions).toHaveLength(0)

  // Reopening the batch after the refused background close leaves it unlocked.
  await page.getByRole("button", { name: "Várakozók" }).click()
  await page.getByRole("button", { name: /Megnyitás/ }).click()
  await expect(ui.close).toBeEnabled()
})

test("allows leaving during pending bulk approval without a dialog and finishes in background on success", async ({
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
  const patchStatuses: number[] = []
  page.on("response", (response) => {
    if (
      response.request().method() === "PATCH" &&
      new URL(response.url()).pathname.includes("/frames/")
    ) {
      patchStatuses.push(response.status())
    }
  })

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

  try {
    await ui.restOk.click()
    await patchSeen
    await expect(ui.ok).toBeDisabled()
    await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
    await expect(ui.close).toBeDisabled()

    await page.getByRole("button", { name: "Vissza", exact: true }).click()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)

    // Move to a non-inbox screen so any unwanted navigation back to inbox is observable.
    await page.getByRole("button", { name: "Döntések" }).click()
    await expect(page.getByLabel("Útvonal")).toContainText("Döntések")
  } finally {
    releasePatch?.()
  }

  // The background save completes in the browser while the destination stays the current page.
  await expect(page.locator("html")).toHaveAttribute(
    "data-fixture-frame-writes",
    "2"
  )
  await page.evaluate(() => {
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        resolve()
      })
    })
  })
  expect(patchStatuses).toEqual([200, 200])
  await expect(
    page.getByLabel("Útvonal").locator("[data-slot='breadcrumb-page']")
  ).toHaveText("Döntések")
  await expect(ui.frame).toHaveCount(0)
  expect(
    (await batch.read()).frames.filter((frame) => frame.verdict === "ok")
  ).toHaveLength(26)

  // Reopening the series shows the saved verdicts and the unlocked controls.
  await page.getByRole("button", { name: "Várakozók" }).click()
  await reopenFreshSeries(page)
  await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
  await expect(ui.close).toBeEnabled()
  await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
  await expect(ui.reviewedHeading).toHaveText("Átnézett képek (26)")
  expect(patchRequests).toBe(2)
  expect(
    (await batch.read()).frames.filter((frame) => frame.verdict === "ok")
  ).toHaveLength(26)
  await expect(
    page.locator('[data-slot="toast"][data-type="error"]')
  ).toHaveCount(0)
  await expect(page.getByLabel("Útvonal")).toContainText(
    "Admin oldalak: 13 oldal két szélességben"
  )
})

test("applies saved bulk approvals to a series reopened before the held answer arrives", async ({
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

  try {
    await ui.restOk.click()
    await patchSeen
    await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
    await expect(ui.close).toBeDisabled()

    await page.getByRole("button", { name: "Vissza", exact: true }).click()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    await page.getByRole("button", { name: "Döntések" }).click()
    await expect(page.getByLabel("Útvonal")).toContainText("Döntések")

    // Reopen the same series while the first write is still held: the editor loads the pre-save state.
    await page.getByRole("button", { name: "Várakozók" }).click()
    await reopenFreshSeries(page)
    await expect(page.getByText("2 kép vár átnézésre")).toBeVisible()
    await expect(ui.close).toBeDisabled()
  } finally {
    releasePatch?.()
  }

  await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
  await expect(ui.close).toBeEnabled()
  await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
  await expect(ui.verdict).toHaveText("Rendben")
  await expect(ui.reviewedHeading).toHaveText("Átnézett képek (26)")
  expect(patchRequests).toBe(2)
  await expect(
    page.locator('[data-slot="toast"][data-type="error"]')
  ).toHaveCount(0)
  await expect(ui.frame).toBeVisible()
  await expect(page.getByLabel("Útvonal")).toContainText(
    "Admin oldalak: 13 oldal két szélességben"
  )
})

test("keeps a newer saved verdict and note when a late bulk approval answer arrives", async ({
  page,
  batch,
  request,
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
  let savedFrame: unknown

  await page.route("**/api/reviews/*/frames/*", async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.fallback()
      return
    }
    patchRequests++
    if (patchRequests === 1) {
      const path = new URL(route.request().url()).pathname
      const response = await route.fetch({ url: `${batch.apiUrl}${path}` })
      savedFrame = await response.json()
      patchIntercepted?.()
      await patchGate
      await route.fulfill({ response, json: savedFrame })
      return
    }
    await route.fallback()
  })

  const newerNote = "A későbbi mentett megjegyzés."
  try {
    await ui.restOk.click()
    await patchSeen

    const saveResponse = await request.patch(
      `${batch.apiUrl}/api/reviews/${encodeURIComponent(batch.id)}/frames/f-login-390`,
      { data: { verdict: "change", note: newerNote } }
    )
    expect(saveResponse.ok(), await saveResponse.text()).toBe(true)
    await batch.publish({ kind: "review", review: await batch.review() })

    await expect(ui.frame).toHaveAttribute("data-frame-id", "f-login-390")
    await expect(ui.verdict).toHaveText("Változtatás kell")
    await expect(ui.whole).toHaveValue(newerNote)
  } finally {
    releasePatch?.()
  }

  await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
  await expect(ui.verdict).toHaveText("Változtatás kell")
  await expect(ui.whole).toHaveValue(newerNote)
  const reviewedRow = ui.reviewed
    .getByRole("listitem")
    .filter({ hasText: "Belépés · 390 px" })
  await expect(reviewedRow).toHaveCount(1)
  await expect(reviewedRow.locator("[data-slot='badge']")).toHaveText(
    "Változtatás kell"
  )
  await expect(reviewedRow).toContainText(newerNote)
  const stored = await batch.read()
  expect(stored.frames.find((frame) => frame.id === "f-login-390")).toMatchObject(
    { verdict: "change", note: newerNote }
  )
  expect(stored.frames.find((frame) => frame.id === "f-login-1440")).toMatchObject(
    { verdict: "ok" }
  )
  expect(patchRequests).toBe(2)
  await expect(
    page.locator('[data-slot="toast"][data-type="error"]')
  ).toHaveCount(0)
})

test("allows leaving during pending bulk approval without a dialog and shows red error toast on current screen on refusal", async ({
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

  await page.route(
    "**/api/reviews/*/frames/*",
    async (route) => {
      if (route.request().method() !== "PATCH") {
        await route.fallback()
        return
      }
      patchIntercepted?.()
      await patchGate
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ _tag: "Refused", reason: "status" }),
      })
    },
    { times: 1 }
  )

  try {
    await ui.restOk.click()
    await patchSeen

    await page.getByRole("button", { name: "Vissza", exact: true }).click()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    await page.getByRole("button", { name: "Döntések" }).click()
    await expect(page.getByLabel("Útvonal")).toContainText("Döntések")
  } finally {
    releasePatch?.()
  }

  const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(errorToast).toBeVisible()
  await expect(errorToast).toContainText("Nem sikerült menteni")
  await expect(errorToast.locator('[data-slot="toast-description"]')).toHaveText("A tétel jelenlegi állapotában ez a művelet nem végezhető el.")
  await expectDestructiveToastIndicator(page, errorToast)
  await expect(page.getByLabel("Útvonal")).toContainText("Döntések")
  const stored = await batch.read()
  expect(stored.frames.filter((frame) => frame.verdict === "ok")).toHaveLength(
    24
  )
  expect(
    stored.frames.filter((frame) => frame.verdict === "change")
  ).toHaveLength(0)
  expect(stored.decisions).toHaveLength(0)

  // Reopening the batch after the refused background bulk approval leaves it unlocked.
  await page.getByRole("button", { name: "Várakozók" }).click()
  await page.getByRole("button", { name: /Megnyitás/ }).click()
  await expect(ui.restOk).not.toHaveAttribute("aria-disabled", "true")
})
