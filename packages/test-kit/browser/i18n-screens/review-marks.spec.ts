import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, type Page } from "@playwright/test"
import { reviewMarksRequests, reviewMarksResponses } from "../../fixtures/i18n-screens/review-marks.ts"
import { extensionSettings, settings } from "./config.ts"
import { useMarks, useReview } from "./review-marks-events.ts"
import { compareReviewImages, reviewImages } from "./review-marks-images.ts"
import { openControlWeb, withControlExtension } from "./shared-controls.ts"

const launchArguments = [settings.controlRasterizationFlag]
test.use({ launchOptions: { args: launchArguments } })
test.describe.configure({ mode: "parallel" })

async function captureReviewWrites(page: Page) {
  const calls: unknown[] = []
  for (const key of ["comment", "decision"] as const) {
    const expected = reviewMarksRequests[key]
    await page.route(url => url.pathname === expected.url, async route => {
      const request = route.request()
      const body: unknown = request.postDataJSON()
      calls.push({ url: new URL(request.url()).pathname, method: request.method(), body })
      await route.fulfill({ json: reviewMarksResponses[key] })
    })
  }
  return calls
}

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    for (const screen of ["marks", "review"] as const) {
      const events = screen === "marks" ? useMarks : useReview
      test(screen + " matches the original in both clients in " + language + " " + mode, async ({ page, context }) => {
        await openControlWeb(page, language, mode, "/", screen === "marks" ? "marks-reference" : "review-reference")
        const original = await reviewImages(page, language, mode, screen)
        const writes = await captureReviewWrites(page)
        await events(page, language)
        expect(writes).toEqual(screen === "marks" ? [] : [reviewMarksRequests.comment, reviewMarksRequests.decision])

        const check = async (target: Page) => {
          compareReviewImages(original, await reviewImages(target, language, mode, screen))
          await events(target, language)
        }
        const shared = await context.newPage()
        await withRelease(async () => {
          await openControlWeb(shared, language, mode, "/", screen)
          await check(shared)
        }, () => shared.close())
        await withControlExtension(language, mode, async (tab, url) => {
          await tab.setViewportSize(extensionSettings.panel)
          await tab.goto(url + "?controls=" + screen)
          await check(tab)
        }, "sidepanel", launchArguments)
      })
    }
  }
}
