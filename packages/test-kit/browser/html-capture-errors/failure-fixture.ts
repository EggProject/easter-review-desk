import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, type Page } from "@playwright/test"
import { markNumbers, observeFrames } from "../frame-messages/instrumentation.ts"
import { openReview } from "../html-mark-capture/fixture.ts"
import { savedMarkers } from "./fixture.ts"

export async function beginReview(page: Page, desk: Parameters<typeof openReview>[1]) {
  await observeFrames(page)
  await openReview(page, desk, "scroll")
  await page.getByRole("button", { name: "390 px", exact: true }).click()
  const frame = page.locator('[data-html-pane="a"] iframe').contentFrame()
  const root = frame.locator("html")
  const draw = page.getByRole("button", { name: "Jelölés rajzolása", exact: true })
  const note = page.getByRole("textbox", { name: "Mit látsz itt?" })
  const form = page.locator("form").filter({ has: note })
  const picture = form.getByRole("img", { name: "A megjelölt HTML-oldal" })
  const row = frame.locator("#row-mug")
  const toast = page.locator('[data-slot="toast"]').filter({
    has: page.getByText("Nem sikerült képet készíteni", { exact: true }),
  })
  const before = await savedMarkers(page, desk.ids.scroll)
  const writes: string[] = []
  page.on("request", (request) => {
    const url = new URL(request.url())
    if (url.origin === desk.origin && url.pathname.startsWith("/api/") && request.method() !== "GET") {
      writes.push(request.method() + " " + url.pathname)
    }
  })

  async function expectOverlays() {
    expect(await rendered(root, () => markNumbers(root), matches(["1", "2", "3", "4", "5"]))).toEqual(["1", "2", "3", "4", "5"])
    await expect(root.locator("desk-marks-layer")).toHaveCSS("opacity", "1")
  }

  async function expectUnchanged() {
    expect(await savedMarkers(page, desk.ids.scroll)).toEqual(before)
    expect(writes).toEqual([])
  }

  await expectOverlays()
  await draw.click()
  await expect(root).toHaveCSS("touch-action", "none")

  async function expectFailure(reason: string) {
    await expect(toast).toBeVisible()
    await expect(toast.locator('[data-slot="toast-description"]')).toHaveText(reason)
    await expect(toast.locator('[data-slot="toast-icon"] .text-destructive')).toBeVisible()
    await expect(form).toHaveCount(0)
    await expect(draw).toBeEnabled()
    await expect(draw).toHaveAttribute("aria-pressed", "true")
    await expectOverlays()
    await expectUnchanged()
  }

  return { frame, row, root, note, form, picture, before, expectOverlays, expectUnchanged, expectFailure }
}
