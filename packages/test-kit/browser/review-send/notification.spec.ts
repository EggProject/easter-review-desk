import { openEvents } from "../live-page-submit/event-log.ts"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { suite as scenario } from "./config.ts"
import { expect } from "@playwright/test"
import { text } from "@easter-review-desk/test-fixtures/server/mcp/tools/review-send/samples"
import { postDecision, readDeskReviews, setClock } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { deskTest } from "../app-routes/harness.ts"
import { waitingBadge, waitForArrivalReport } from "../arrival-notification/desk.ts"
import { readArrivalOutcome } from "../arrival-notification/intake.ts"
import { observeNotifications, readNotifications, readPermissionRequests } from "../arrival-notification/observer.ts"
import { sendReview, sessionId } from "./desk.ts"

const test = deskTest()
const insecureHost = scenario.insecureHost
test.use({ launchOptions: { args: [`${scenario.resolver} ${insecureHost} ${shared.fixtures.host}`] } })
const arrivalTitle = "Megérkezett termékkártya"
const cases = [
  { status: "granted", reason: "" },
  { status: "denied", reason: "Permission was denied." },
  { status: "insecure-or-unsupported", reason: "Notifications are unavailable." },
  { status: "disconnected", reason: "No browser reported the notification outcome." },
] as const

for (const { status, reason } of cases) {
  test(`matches the saved ID and actual Chrome notification outcome when ${status}`, async ({ deskUrl, page }) => {
    await page.goto(deskUrl)
    await expect(waitingBadge(page)).toHaveText("0")
    const initial = await sendReview(deskUrl, text)
    expect(initial.delivery).toBe("neither")
    await postDecision(deskUrl, initial.id, { outcome: "accepted", note: "" })
    const context = page.context()
    const address = new URL(deskUrl)
    if (status === "insecure-or-unsupported") address.hostname = insecureHost
    const inboxUrl = new URL("/?screen=inbox", address).href

    await observeNotifications(context)
    await page.goto(inboxUrl)
    await expect(page.getByText("Nincs rád váró tétel")).toBeVisible()
    await expect(waitingBadge(page)).toHaveText("0")
    expect(await page.evaluate(() => isSecureContext)).toBe(status !== "insecure-or-unsupported")
    if (status === "granted") {
      expect(await page.evaluate(() => Notification.permission)).toBe("default")
      await page.getByRole("button", { name: "Értesítések engedélyezése" }).click()
      expect(await readPermissionRequests(page)).toBe(1)
      await context.grantPermissions(["notifications"], { origin: address.origin })
      expect(await rendered(page, () => page.evaluate(() => Notification.permission), matches("granted"))).toBe("granted")
    }
    if (status === "denied") {
      // Browser.* lives on the browser session, and this context is not the default one.
      const { targetInfo } = await (await context.newCDPSession(page)).send("Target.getTargetInfo")
      const browser = context.browser()
      if (browser === null) throw new Error("Missing browser session")
      await (await browser.newBrowserCDPSession()).send("Browser.setPermission", {
        permission: { name: "notifications" }, setting: "denied", origin: address.origin,
        browserContextId: targetInfo.browserContextId,
      })
      expect(await rendered(page, () => page.evaluate(() => Notification.permission), matches("denied"))).toBe("denied")
    }
    if (status === "disconnected") {
      await context.grantPermissions(["notifications"], { origin: address.origin })
      const disconnected = page.waitForEvent("requestfailed", {
        predicate: (request) => new URL(request.url()).pathname === "/api/events",
      })
      await context.setOffline(true)
      await disconnected
    }

    const focusedControl = page.getByRole("button", { name: "Döntések", exact: true })
    await focusedControl.focus()
    await expect(focusedControl).toBeFocused()
    const focused = await page.evaluate(() => document.hasFocus())
    const report = status === "disconnected" ? undefined : waitForArrivalReport(page)
    let returned = false
    const commits = status === "disconnected" ? await openEvents(deskUrl) : undefined
    const call = sendReview(address.origin, { ...text, title: arrivalTitle }, deskUrl).then((result) => {
      returned = true
      return result
    })
    if (status === "disconnected") {
      if (!commits) throw new Error("Missing event stream")
      try {
        await commits.received(2)
        expect((await readDeskReviews(deskUrl)).some(({ title }) => title === arrivalTitle)).toBe(true)
      } finally {
        await commits.close()
      }
      await setClock(deskUrl, "2026-12-11T20:30:01.999Z")
      expect(returned).toBe(false)
      await setClock(deskUrl, "2026-12-11T20:30:02.000Z")
    }
    const saved = await call
    const notified = status === "granted"
    const [outcome, reviews] = await Promise.all([
      readArrivalOutcome(deskUrl, saved.id),
      readDeskReviews(deskUrl),
    ])
    expect(outcome).toEqual({ reviewId: saved.id, status, notified, ...(notified ? {} : { reason }) })
    const savedItem = reviews.find(({ id }) => id === saved.id)
    expect(savedItem).toMatchObject({ title: arrivalTitle, status: "waiting-user" })
    expect(saved).toMatchObject({ round: 1, delivery: notified ? "notified" : "neither", warnings: notified ? [] : [reason] })
    expect(await report).toEqual(status === "disconnected" ? undefined : {
      status: 204, report: { reviewId: saved.id, notified, ...(notified ? {} : { reason }) },
    })
    await expect(waitingBadge(page)).toHaveText(status === "disconnected" ? "0" : "1")
    expect(await readNotifications(page)).toEqual(notified ? [{ title: arrivalTitle, body: sessionId }] : [])
    await expect(page).toHaveURL(inboxUrl)
    expect(await page.evaluate(() => document.hasFocus())).toBe(focused)
    await expect(focusedControl).toBeFocused()
  })
}
