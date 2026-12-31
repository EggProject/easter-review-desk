import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config } from "@easter-review-desk/browser-harness/config"
import { deskOrigins, resolverRule, suite } from "./config.ts"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { buildProbe } from "./bundle.ts"
import {
  arrivalToast,
  capture,
  expectForegroundWindow,
  openDesk,
  withForegroundWindow,
  waitForArrivalReport,
  waitingBadge,
} from "./desk.ts"
import {
  advanceArrivalClock,
  arrivalSession,
  arrivalTitle,
  readArrivalOutcome,
  sendReview,
  serviceUrl,
  textReview,
} from "./intake.ts"
import { startDeskOrigin } from "./desk-origin.ts"
import { observeNotifications, readNotifications, readPermissionRequests } from "./observer.ts"

// a host name that is neither localhost nor a loopback literal makes Chrome treat the desk as a remote plain HTTP origin
test.use({ launchOptions: { args: [resolverRule(suite)] } })

interface Scene {
  readonly api: string
  readonly desk: string
  readonly remoteDesk: string
}

async function withService(run: (scene: Scene) => Promise<void>, args: readonly string[] = []): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "arrival-notification-"))
  try {
    const dist = await buildProbe(folder)
    const service = await startService("apps/server/test/events/browser-arrival.ts", args)
    try {
      const api = serviceUrl(service.line)
      const origin = await startDeskOrigin(dist, api)
      try {
        await run({ api, ...deskOrigins(suite, origin.port) })
      } finally {
        await origin.close()
      }
    } finally {
      await service.stop()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

async function denyNotifications(browser: Browser, context: BrowserContext, page: Page, origin: string): Promise<void> {
  const { targetInfo } = await (await context.newCDPSession(page)).send("Target.getTargetInfo")
  await (await browser.newBrowserCDPSession()).send("Browser.setPermission", {
    permission: { name: "notifications" },
    setting: "denied",
    origin,
    ...(targetInfo.browserContextId === undefined ? {} : { browserContextId: targetInfo.browserContextId }),
  })
}

test("grants notification permission with the in-app action and notifies one new arrival on an empty queue", async ({
  page,
  context,
  browser,
}) => {
  await withService(async ({ api, desk }) => {
    await observeNotifications(context)
    await openDesk(page, desk, suite.probeBase)
    expect(await page.evaluate(() => Notification.permission)).toBe("default")
    const allow = page.getByRole("button", { name: "Értesítések engedélyezése" })
    await expect(waitingBadge(page)).toHaveText("0")
    await expect(page.getByText("Nincs rád váró tétel")).toBeVisible()
    expect(await readPermissionRequests(page)).toBe(0)

    await allow.click()
    expect(await readPermissionRequests(page)).toBe(1)
    // the pinned Chrome answers the page's request without a prompt, so the suite gives the answer a person gives
    await context.grantPermissions(["notifications"], { origin: desk })
    expect(await rendered(page, () => page.evaluate(() => Notification.permission), matches("granted"))).toBe("granted")
    await expect(allow).toHaveCount(0)

    await withForegroundWindow(browser, async (foreground) => {
      const report = waitForArrivalReport(page)
      const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
      await expect(waitingBadge(page)).toHaveText("1")
      const toast = arrivalToast(page, arrivalTitle)
      await expect(toast.locator('[data-slot="toast-title"]')).toHaveText("Új tétel érkezett")
      await expect(toast.locator('[data-slot="toast-description"]')).toHaveText(arrivalTitle)
      await expect(toast.getByRole("button", { name: "Megnyitás" })).toBeVisible()
      expect(await readNotifications(page)).toEqual([{ title: arrivalTitle, body: arrivalSession }])

      const sent = await report
      expect(sent.status).toBe(204)
      expect(sent.report).toStrictEqual({ reviewId, notified: true })
      expect(await readArrivalOutcome(api, reviewId)).toStrictEqual({ ...sent.report, status: "granted" })
      await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
      await expectForegroundWindow(foreground)
    })
  })
})

test("reports a never asked permission with its own reason and shows no system notification", async ({
  page,
  context,
}) => {
  await withService(async ({ api, desk }) => {
    await observeNotifications(context)
    await openDesk(page, desk, suite.probeBase)
    expect(await page.evaluate(() => Notification.permission)).toBe("default")
    await expect(page.getByRole("button", { name: "Értesítések engedélyezése" })).toBeVisible()
    await expect(waitingBadge(page)).toHaveText("0")

    const report = waitForArrivalReport(page)
    const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
    await expect(waitingBadge(page)).toHaveText("1")
    await expect(arrivalToast(page, arrivalTitle)).toBeVisible()
    expect(await readNotifications(page)).toEqual([])
    const sent = await report
    expect(sent.status).toBe(204)
    expect(sent.report).toStrictEqual({
      reviewId,
      notified: false,
      reason: "Permission was not requested.",
    })
    expect(await readArrivalOutcome(api, reviewId)).toStrictEqual({ ...sent.report, status: "not-requested" })
    await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
  })
})

for (const body of ["Arrival confirmation could not be stored.", ""]) {
  test(`shows the HTTP status in a red error toast for an arrival report failure with ${body ? "a server message" : "an empty body"}`, async ({
    page,
    context,
  }) => {
    await withService(async ({ api, desk }) => {
      await observeNotifications(context)
      await context.grantPermissions(["notifications"], { origin: desk })
      await page.route("**/api/events/arrival", (route) =>
        route.fulfill({ status: 500, contentType: "text/plain", body })
      )
      await openDesk(page, desk, suite.probeBase)

      const report = waitForArrivalReport(page)
      const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
      await expect(waitingBadge(page)).toHaveText("1")
      const errorToast = page.locator('[data-slot="toast"][data-type="error"]')
      await expect(errorToast).toBeVisible()
      await expect(errorToast.locator('[data-slot="toast-title"]')).toHaveText(
        "A kérés sikertelen (HTTP 500)."
      )
      await expect(errorToast.locator('[data-slot="toast-icon"] svg.text-destructive')).toBeVisible()
      const sent = await report
      expect(sent.status).toBe(500)
      expect(sent.report).toStrictEqual({ reviewId, notified: true })
    })
  })
}

test("keeps the highlighted inbox row and preview when a newer arrival sorts first", async ({ page }) => {
  await withService(async ({ api, desk }) => {
    const initialTitle = "Termékkártya fejléc"
    const initialId = await sendReview(api, textReview(initialTitle, arrivalSession))
    await openDesk(page, desk, suite.probeBase)
    await page.getByRole("button", { name: "Legújabb" }).click()
    const selectedRow = page.locator(`#inbox-row-${initialId}`)
    const preview = page.getByRole("heading", { name: initialTitle, exact: true })
    await expect(selectedRow).toHaveAttribute("aria-current", "true")
    await expect(preview).toBeVisible()

    const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
    await expect(waitingBadge(page)).toHaveText("2")
    await expect(page.locator('[id^="inbox-row-"]').first()).toHaveAttribute("id", `inbox-row-${reviewId}`)
    await expect(selectedRow).toHaveAttribute("aria-current", "true")
    await expect(preview).toBeVisible()
  })
})

test("keeps the open review view and the foreground window unchanged while the counter grows", async ({
  page,
  context,
  browser,
}) => {
  await withService(async ({ api, desk }) => {
    await page.setViewportSize({ width: config.scenarios.desktopWidth, height: config.scenarios.desktopHeight })
    await observeNotifications(context)
    await context.grantPermissions(["notifications"], { origin: desk })
    await openDesk(page, desk, suite.probeBase)
    const initialId = await sendReview(api, textReview("Termékkártya fejléc", "worker-26"))
    await expect(waitingBadge(page)).toHaveText("1")
    await page.locator(`#inbox-row-${initialId}`).dblclick()
    const screen = page.getByTestId("fixture-screen")
    await expect(screen).toHaveAttribute("data-review-id", initialId)
    await expect(page.locator("section header h1")).toHaveText("Termékkártya fejléc")
    const earlier = (await readNotifications(page)).length

    await withForegroundWindow(browser, async (foreground) => {
      const activeBefore = await page.evaluate(() => document.activeElement?.tagName ?? "")
      const report = waitForArrivalReport(page)
      const arrivalId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
      await expect(waitingBadge(page)).toHaveText("2")
      await expect(arrivalToast(page, arrivalTitle)).toBeVisible()
      expect((await readNotifications(page)).slice(earlier)).toEqual([{ title: arrivalTitle, body: arrivalSession }])
      const sent = await report
      expect(sent.status).toBe(204)
      expect(sent.report).toStrictEqual({ reviewId: arrivalId, notified: true })
      expect(await readArrivalOutcome(api, arrivalId)).toStrictEqual({ ...sent.report, status: "granted" })

      await expect(screen).toHaveAttribute("data-screen", "review")
      await expect(screen).toHaveAttribute("data-review-id", initialId)
      await expect(page.locator("section header h1")).toHaveText("Termékkártya fejléc")
      expect(await page.evaluate(() => document.activeElement?.tagName ?? "")).toBe(activeBefore)
      await expectForegroundWindow(foreground)
      await capture(page, suite.evidenceDirectory, suite.unchangedView, config.scenarios.desktopWidth)
    })
  })
})

test("shows no system notification with denied permission while the counter grows", async ({
  page,
  context,
  browser,
}) => {
  await withService(async ({ api, desk }) => {
    await page.setViewportSize({ width: config.scenarios.desktopWidth, height: config.scenarios.desktopHeight })
    await observeNotifications(context)
    await denyNotifications(browser, context, page, desk)
    await openDesk(page, desk, suite.probeBase)
    expect(await page.evaluate(() => Notification.permission)).toBe("denied")
    await expect(page.getByRole("button", { name: "Értesítések engedélyezése" })).toHaveCount(0)
    await expect(waitingBadge(page)).toHaveText("0")

    await withForegroundWindow(browser, async (foreground) => {
      const report = waitForArrivalReport(page)
      const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
      await expect(waitingBadge(page)).toHaveText("1")
      await expect(arrivalToast(page, arrivalTitle)).toBeVisible()
      expect(await readNotifications(page)).toEqual([])
      const sent = await report
      expect(sent.status).toBe(204)
      expect(sent.report).toStrictEqual({ reviewId, notified: false, reason: "Permission was denied." })
      expect(await readArrivalOutcome(api, reviewId)).toStrictEqual({ ...sent.report, status: "denied" })
      await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
      await capture(page, suite.evidenceDirectory, suite.counterOnly, config.scenarios.desktopWidth)
      await expectForegroundWindow(foreground)
    })
  })
})

test("shows no system notification on the remote plain HTTP origin while the counter grows", async ({
  page,
  context,
  browser,
}) => {
  await withService(async ({ api, remoteDesk }) => {
    await observeNotifications(context)
    await openDesk(page, remoteDesk, suite.probeBase)
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false)
    await expect(page.getByRole("button", { name: "Értesítések engedélyezése" })).toHaveCount(0)
    await expect(waitingBadge(page)).toHaveText("0")

    await withForegroundWindow(browser, async (foreground) => {
      const report = waitForArrivalReport(page)
      const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
      await expect(waitingBadge(page)).toHaveText("1")
      await expect(arrivalToast(page, arrivalTitle)).toBeVisible()
      expect(await readNotifications(page)).toEqual([])
      const sent = await report
      expect(sent.status).toBe(204)
      expect(sent.report).toStrictEqual({ reviewId, notified: false, reason: "Notifications are unavailable." })
      expect(await readArrivalOutcome(api, reviewId)).toStrictEqual({ ...sent.report, status: "insecure-or-unsupported" })
      await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
      await expectForegroundWindow(foreground)
    })
  })
})

test("keeps a loaded item once and repeats no notification after an SSE reconnect", async ({ page, context }) => {
  await withService(async ({ api, desk }) => {
    await observeNotifications(context)
    await context.grantPermissions(["notifications"], { origin: desk })
    await openDesk(page, desk, suite.probeBase)
    const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
    await expect(waitingBadge(page)).toHaveText("1")
    await expect(arrivalToast(page, arrivalTitle)).toBeVisible()
    expect(await readNotifications(page)).toHaveLength(1)

    const menuItem = page.locator('[data-sidebar="menu-item"]').filter({ hasText: "Várakozók" }).first()
    const menuButton = menuItem.locator('[data-sidebar="menu-button"]')
    const boxBefore = await menuItem.boundingBox()
    expect(boxBefore).not.toBeNull()
    const activeBefore = await menuButton.getAttribute("data-active")

    const disconnected = page.waitForEvent("requestfailed", {
      predicate: (request) => new URL(request.url()).pathname === "/api/events",
    })
    await context.setOffline(true)
    await disconnected
    const updatedTitle = `${arrivalTitle} (javítva)`
    expect(await sendReview(api, textReview(updatedTitle, arrivalSession, reviewId))).toBe(reviewId)
    const freshStream = page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/events" && response.status() === 200,
    )
    await context.setOffline(false)
    await freshStream
    await expect(page.locator(`#inbox-row-${reviewId}`)).toContainText(updatedTitle)

    expect(await readNotifications(page)).toHaveLength(1)
    await expect(page.locator(`#inbox-row-${reviewId}`)).toHaveCount(1)
    await expect(waitingBadge(page)).toHaveText("1")
    expect(await menuItem.boundingBox()).toEqual(boxBefore)
    expect(await menuButton.getAttribute("data-active")).toBe(activeBefore)
    await expect(arrivalToast(page, updatedTitle)).toHaveCount(0)

    await page.reload()
    await openDesk(page, desk, suite.probeBase)
    await expect(page.locator("html")).toHaveAttribute("data-desk-commits", "2")
    await expect(waitingBadge(page)).toHaveText("1")
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
    expect(await readNotifications(page)).toEqual([])
  })
})

test("closes the disconnected arrival rendezvous at the contract deadline", async ({
  page,
  context,
  browser,
}) => {
  await withService(async ({ api, desk }) => {
    await observeNotifications(context)
    await context.grantPermissions(["notifications"], { origin: desk })
    await openDesk(page, desk, suite.probeBase)
    await expect(waitingBadge(page)).toHaveText("0")

    await withForegroundWindow(browser, async (foreground) => {
      const reports: string[] = []
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/events/arrival") reports.push(request.method())
      })
      const disconnected = page.waitForEvent("requestfailed", {
        predicate: (request) => new URL(request.url()).pathname === "/api/events",
      })
      await context.setOffline(true)
      await disconnected

      const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
      expect(await advanceArrivalClock(api, reviewId, 1_999)).toBeUndefined()
      const expected = {
        reviewId, notified: false, status: "disconnected", reason: "No browser reported the notification outcome.",
      }
      expect(await advanceArrivalClock(api, reviewId, 1)).toStrictEqual(expected)
      expect(await readArrivalOutcome(api, reviewId)).toStrictEqual(expected)
      expect(await readNotifications(page)).toEqual([])
      expect(reports).toEqual([])
      await expect(page.getByTestId("fixture-screen")).toHaveAttribute("data-screen", "inbox")
      await expect(page.getByText("Nincs rád váró tétel")).toBeVisible()
      await expect(waitingBadge(page)).toHaveText("0")
      await expectForegroundWindow(foreground)
    })
  }, ["--test-clock"])
})

test("opens the arrived item from the toast and guards a half-written note with Maradok and Eldobom", async ({
  page,
  context,
}) => {
  await withService(async ({ api, desk }) => {
    await observeNotifications(context)
    await context.grantPermissions(["notifications"], { origin: desk })
    await openDesk(page, desk, suite.probeBase)
    const writes: string[] = []
    page.on("request", (request) => {
      if (request.method() !== "GET") writes.push(new URL(request.url()).pathname)
    })

    const firstId = await sendReview(api, textReview("Első tétel", "worker-26"))
    await expect(waitingBadge(page)).toHaveText("1")
    const firstToast = arrivalToast(page, "Első tétel")
    await firstToast.getByRole("button", { name: "Megnyitás" }).click()
    const screen = page.getByTestId("fixture-screen")
    await expect(screen).toHaveAttribute("data-screen", "review")
    await expect(screen).toHaveAttribute("data-review-id", firstId)
    await firstToast.getByRole("button", { name: "Értesítés bezárása", exact: true }).click()
    await expect(firstToast).toHaveCount(0)
    const note = page.locator("#draft-note")
    await note.fill("Félkész megjegyzés")

    const report = waitForArrivalReport(page)
    const arrivalId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
    await expect(waitingBadge(page)).toHaveText("2")
    const toast = arrivalToast(page, arrivalTitle)
    await expect(toast.locator('[data-slot="toast-title"]')).toHaveText("Új tétel érkezett")
    await expect(toast.locator('[data-slot="toast-description"]')).toHaveText(arrivalTitle)
    await expect(toast.getByRole("button", { name: "Megnyitás" })).toBeVisible()
    await capture(page, suite.evidenceDirectory, suite.notificationOpen, config.browser.viewport.width)
    expect((await report).report.reviewId).toBe(arrivalId)

    await toast.getByRole("button", { name: "Megnyitás" }).click()
    const dialog = page.getByRole("alertdialog")
    await expect(dialog.getByText("Eldobod a félkész megjegyzést?")).toBeVisible()
    await dialog.getByRole("button", { name: "Maradok" }).click()
    await expect(dialog).toHaveCount(0)
    await expect(screen).toHaveAttribute("data-review-id", firstId)
    await expect(note).toHaveValue("Félkész megjegyzés")

    await toast.getByRole("button", { name: "Megnyitás" }).click()
    await dialog.getByRole("button", { name: "Eldobom" }).click()
    await expect(dialog).toHaveCount(0)
    await expect(screen).toHaveAttribute("data-review-id", arrivalId)
    await expect(page.locator("section header h1")).toHaveText(arrivalTitle)
    await expect(note).toHaveValue("")
    expect(writes.filter((path) => path !== "/api/events/arrival")).toEqual([])
  })
})

test("F6 reaches the arrival action and Escape dismisses only its toast before leaving the review", async ({
  page,
  context,
}) => {
  await withService(async ({ api, desk }) => {
    await observeNotifications(context)
    await context.grantPermissions(["notifications"], { origin: desk })
    await openDesk(page, desk, suite.probeBase)
    await expect(waitingBadge(page)).toHaveText("0")

    const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
    const toast = arrivalToast(page, arrivalTitle)
    const open = toast.getByRole("button", { name: "Megnyitás" })
    await expect(open).toBeVisible()
    async function focusAction() {
      await page.keyboard.press("F6")
      await page.keyboard.press("Tab")
      await page.keyboard.press("Tab")
      await expect(open).toBeFocused()
    }
    await focusAction()
    await page.keyboard.press("Enter")
    const screen = page.getByTestId("fixture-screen")
    await expect(screen).toHaveAttribute("data-review-id", reviewId)
    await expect(screen.getByRole("heading", { name: arrivalTitle })).toBeFocused()

    await focusAction()
    await page.keyboard.press("Escape")
    await expect(toast).toHaveCount(0)
    await expect(screen).toHaveAttribute("data-review-id", reviewId)
    await page.keyboard.press("Escape")
    await expect(screen).toHaveAttribute("data-screen", "inbox")
  })
})
