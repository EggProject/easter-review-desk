import { config } from "@easter-review-desk/browser-harness/config"
import { expect, type Locator, type Page, type Request } from "@playwright/test"
import { editor } from "./editor.ts"
import { test } from "./fixture.ts"

test.use({ viewport: config.browser.viewport, colorScheme: config.rendering.colorScheme })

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

async function waitForFrame(page: Page) {
  await page.evaluate(() => {
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        resolve()
      })
    })
  })
}

test("releases a pending close on a fresh snapshot that carries the stored decision", async ({
  page,
  batch,
}) => {
  await batch.open({ approveInitial: 26 })
  const ui = editor(page)

  const finishSeen = Promise.withResolvers<undefined>()
  const finishGate = Promise.withResolvers<undefined>()

  await page.route(
    "**/api/reviews/*/frames/finish",
    async (route) => {
      const path = new URL(route.request().url()).pathname
      const response = await route.fetch({ url: `${batch.apiUrl}${path}` })
      finishSeen.resolve(undefined)
      await finishGate.promise
      await route.fulfill({ response })
    },
    { times: 1 }
  )

  try {
    await ui.close.click()
    await finishSeen.promise
    await expect(ui.close).toBeDisabled()

    await batch.reconnect()

    const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
    await expect(errorToast).toBeVisible()
    await expect(errorToast).toContainText("Nem érkezett válasz")
    await expect(errorToast).toContainText("A kérés válasza nem érkezett meg")
    await expectDestructiveToastIndicator(page, errorToast)
    await expect(page.getByText("Elfogadva", { exact: true })).toBeVisible()
    await expect(
      page.getByText("26 rendben, 0 változtatás kell", { exact: true })
    ).toBeVisible()
    await expect(ui.close).toHaveCount(0)
    await expect(ui.restOk).toHaveCount(0)

    await errorToast.locator('[data-slot="toast-close"]').click()
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
  } finally {
    finishGate.resolve(undefined)
  }

  await expect(page.locator("html")).toHaveAttribute(
    "data-fixture-finish-answers",
    "1"
  )
  await waitForFrame(page)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
  await expect(page.getByText("Elfogadva", { exact: true })).toBeVisible()
  await expect(ui.frame).toBeVisible()
  expect((await batch.read()).decisions).toHaveLength(1)
})

test("releases a pending close on an open snapshot and keeps the retry locked when the old answer arrives", async ({
  page,
  batch,
  request,
}) => {
  await batch.open({ approveInitial: 26 })
  const ui = editor(page)

  const finishSeen = Promise.withResolvers<undefined>()
  const finishGate = Promise.withResolvers<undefined>()
  const retrySeen = Promise.withResolvers<Request>()
  const retryGate = Promise.withResolvers<undefined>()
  let finishRequests = 0

  await page.route("**/api/reviews/*/frames/finish", async (route) => {
    finishRequests++
    if (finishRequests === 1) {
      finishSeen.resolve(undefined)
      await finishGate.promise
      await route.fallback()
      return
    }
    retrySeen.resolve(route.request())
    await retryGate.promise
    await route.fallback()
  })

  const newerNote = "A friss kép megjegyzése."
  const changedRow = ui.reviewed
    .getByRole("listitem")
    .filter({ hasText: "Vezérlőpult · 390 px" })
  const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
  try {
    await ui.close.click()
    await finishSeen.promise
    await expect(ui.close).toBeDisabled()

    const saved = await request.patch(
      `${batch.apiUrl}/api/reviews/${encodeURIComponent(batch.id)}/frames/f-dashboard-390`,
      { data: { verdict: "change", note: newerNote } }
    )
    expect(saved.ok(), await saved.text()).toBe(true)

    await batch.reconnect()

    await expect(errorToast).toBeVisible()
    await expect(errorToast).toContainText("Nem érkezett válasz")
    await expectDestructiveToastIndicator(page, errorToast)
    await expect(ui.close).toBeEnabled()
    await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
    await expect(ui.reviewedHeading).toHaveText("Átnézett képek (26)")
    await expect(changedRow).toHaveCount(1)
    await expect(changedRow.locator("[data-slot='badge']")).toHaveText(
      "Változtatás kell"
    )
    await expect(changedRow).toContainText(newerNote)

    await errorToast.locator('[data-slot="toast-close"]').click()
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
    await ui.close.click()
    await retrySeen.promise
    await expect(ui.close).toBeDisabled()

    finishGate.resolve(undefined)
    await expect(page.locator("html")).toHaveAttribute(
      "data-fixture-finish-answers",
      "1"
    )
    await waitForFrame(page)
    await expect(ui.frame).toBeVisible()
    await expect(ui.close).toBeDisabled()
    await expect(page.getByText("Elfogadva", { exact: true })).toHaveCount(0)
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
    await expect(changedRow).toContainText(newerNote)
  } finally {
    finishGate.resolve(undefined)
    retryGate.resolve(undefined)
  }

  const retry = await retrySeen.promise
  const refusal = await retry.response()
  expect(refusal?.status()).toBe(409)
  expect(await refusal?.json()).toStrictEqual({ _tag: "Refused", reason: "status" })
  await expect(errorToast.locator('[data-slot="toast-description"]')).toHaveText("A tétel jelenlegi állapotában ez a művelet nem végezhető el.")
  await expect(ui.close).toBeEnabled()
  expect((await batch.read()).decisions).toHaveLength(1)
})

test("releases a pending bulk approval on a fresh snapshot and applies the late answer only to open pictures", async ({
  page,
  batch,
  request,
}) => {
  await batch.open({ approveInitial: 24 })
  const ui = editor(page)

  const patchSeen = Promise.withResolvers<undefined>()
  const patchGate = Promise.withResolvers<undefined>()
  let patchRequests = 0

  await page.route("**/api/reviews/*/frames/*", async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.fallback()
      return
    }
    patchRequests++
    if (patchRequests === 1) {
      patchSeen.resolve(undefined)
      await patchGate.promise
    }
    await route.fallback()
  })

  const newerNote = "A friss megjegyzés a második nyitott képen."
  const newerRow = ui.reviewed
    .getByRole("listitem")
    .filter({ hasText: "Belépés · 1440 px" })
  try {
    await ui.restOk.click()
    await patchSeen.promise
    await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
    await expect(ui.close).toBeDisabled()

    const saved = await request.patch(
      `${batch.apiUrl}/api/reviews/${encodeURIComponent(batch.id)}/frames/f-login-1440`,
      { data: { verdict: "change", note: newerNote } }
    )
    expect(saved.ok(), await saved.text()).toBe(true)

    await batch.reconnect()

    const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
    await expect(errorToast).toBeVisible()
    await expect(errorToast).toContainText("Nem érkezett válasz")
    await expectDestructiveToastIndicator(page, errorToast)
    await expect(page.getByText("1 kép vár átnézésre")).toBeVisible()
    await expect(ui.restOk).not.toHaveAttribute("aria-disabled", "true")
    await expect(ui.ok).toBeEnabled()
    await expect(ui.change).toBeEnabled()
    await expect(ui.reviewedHeading).toHaveText("Átnézett képek (25)")
    await expect(newerRow).toHaveCount(1)
    await expect(newerRow.locator("[data-slot='badge']")).toHaveText(
      "Változtatás kell"
    )
    await expect(newerRow).toContainText(newerNote)

    await errorToast.locator('[data-slot="toast-close"]').click()
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
  } finally {
    patchGate.resolve(undefined)
  }

  await expect(page.locator("html")).toHaveAttribute(
    "data-fixture-frame-writes",
    "1"
  )
  await expect(page.getByText("0 kép vár átnézésre")).toBeVisible()
  await expect(ui.close).toBeEnabled()
  await expect(ui.restOk).toHaveAttribute("aria-disabled", "true")
  await expect(ui.reviewedHeading).toHaveText("Átnézett képek (26)")
  await expect(newerRow.locator("[data-slot='badge']")).toHaveText(
    "Változtatás kell"
  )
  await expect(newerRow).toContainText(newerNote)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
  expect(patchRequests).toBe(1)
  await expect(ui.frame).toBeVisible()
  const stored = await batch.read()
  expect(stored.frames.find((frame) => frame.id === "f-login-1440")).toMatchObject(
    { verdict: "change", note: newerNote }
  )
  expect(stored.frames.find((frame) => frame.id === "f-login-390")).toMatchObject(
    { verdict: "ok" }
  )
})
