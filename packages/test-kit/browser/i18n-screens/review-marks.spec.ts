import { config } from "@easter-review-desk/browser-harness/config"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, type Page } from "@playwright/test"
import { reviewMarksFixture, reviewMarksRequests, reviewMarksResponses, reviewMarksSample } from "../../fixtures/i18n-screens/review-marks.ts"
import { extensionSettings, settings } from "./config.ts"
import { controlSurface } from "./control-images.ts"
import { useMarks, useReview } from "./review-marks-events.ts"
import { compareReviewImages, reviewImages } from "./review-marks-images.ts"
import { openControlWeb, withControlExtension } from "./shared-controls.ts"

const launchArguments = [settings.controlRasterizationFlag]
test.use({ launchOptions: { args: launchArguments } })
test.describe.configure({ mode: "parallel" })

async function useReviewQueue(page: Page, language: Language) {
  const { labels } = (await reviewMarksFixture(language)).review
  const { title, issueTitle } = reviewMarksSample.review
  const url = new URL(page.url())
  url.searchParams.set("queue", "pair")
  await page.setViewportSize(config.browser.viewport)
  await page.goto(url.href)
  const queue = page.getByRole("navigation", { name: labels.frame.queue })
  const next = queue.getByRole("button", { name: labels.frame.next, exact: true })
  const previous = queue.getByRole("button", { name: labels.frame.previous, exact: true })
  const split = page.getByRole("separator", { name: labels.frame.resizeMarks })
  const lower = page.locator('[data-example="lower-panel"]')
  await expect(page.locator("#splash")).toHaveCount(0)
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeFocused()
  await expect(queue).toContainText("1 / 2")
  await expect(previous).toBeDisabled()
  await expect(next).toBeEnabled()
  await expect(split).toBeVisible()
  await expect(lower).toHaveText(issueTitle)
  const boundary = await split.boundingBox()
  const content = await lower.boundingBox()
  if (!boundary || !content) throw new Error("Missing lower panel geometry")
  expect(content.y).toBeGreaterThanOrEqual(boundary.y + boundary.height)

  await page.keyboard.press("]")
  await expect(queue).toContainText("2 / 2")
  await expect(page.getByRole("heading", { name: issueTitle, exact: true })).toBeFocused()
  await expect(next).toBeDisabled()
  await expect(previous).toBeEnabled()
  await page.keyboard.press("[")
  await expect(queue).toContainText("1 / 2")
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeFocused()
  const note = page.getByRole("textbox", { name: labels.sidePanel.decision.comment, exact: true })
  await note.fill(reviewMarksSample.review.decision.note)
  await page.setViewportSize(extensionSettings.panel)
  await expect(split).toHaveCount(0)
  await expect(note).toHaveValue(reviewMarksSample.review.decision.note)
  await page.setViewportSize(config.browser.viewport)
  await expect(split).toBeVisible()
  await expect(note).toHaveValue(reviewMarksSample.review.decision.note)
  await next.click()
  const guard = page.getByRole("alertdialog", { name: labels.leave.title })
  await expect(guard).toBeVisible()
  await guard.getByRole("button", { name: labels.leave.stay }).click()
  await expect(guard).toHaveCount(0)
  await expect(note).toHaveValue(reviewMarksSample.review.decision.note)
  await next.click()
  await guard.getByRole("button", { name: labels.leave.discard }).click()
  await expect(queue).toContainText("2 / 2")
  await expect(note).toHaveValue("")
  await note.fill(reviewMarksSample.review.decision.note)
  const focusedOption = page.getByRole("radio").first()
  await focusedOption.focus()
  await page.getByRole("button", { name: labels.frame.full, exact: true }).hover()
  const hint = page.locator('[data-slot="tooltip-content"]:visible')
  await expect(hint).toHaveText(labels.frame.fullHint)
  await expect(focusedOption).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(hint).toHaveCount(0)
  await expect(guard).toBeVisible()
  await guard.getByRole("button", { name: labels.leave.stay }).click()
  await expect(guard).toHaveCount(0)
  await expect(note).toHaveValue(reviewMarksSample.review.decision.note)
  await note.clear()
  await previous.click()
  await expect(queue).toContainText("1 / 2")
  await page.setViewportSize(extensionSettings.panel)
  await expect(split).toHaveCount(0)
  await expect(lower).toBeVisible()
  const viewer = await page.locator('[data-example="review-content"] img').boundingBox()
  const inline = await lower.boundingBox()
  const tabs = await page.getByRole("tablist").boundingBox()
  if (!viewer || !inline || !tabs) throw new Error("Missing narrow panel geometry")
  expect(inline.y).toBeGreaterThanOrEqual(viewer.y + viewer.height)
  expect(inline.y + inline.height).toBeLessThanOrEqual(tabs.y)
}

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
    for (const scenario of ["marks", "review images", "review decision", "review queue"] as const) {
      const screen = scenario === "marks" ? "marks" : "review"
      const pictures = scenario === "marks" || scenario === "review images"
      const events = scenario === "marks" ? useMarks
        : scenario === "review queue" ? useReviewQueue
        : scenario === "review decision" ? useReview
        : undefined

      test(scenario + " matches the original in both clients in " + language + " " + mode, async ({ page, context }) => {
        await openControlWeb(page, language, mode, "/", screen === "marks" ? "marks-reference" : "review-reference")
        const original = pictures ? await reviewImages(page, language, mode, screen) : undefined
        if (events) {
          if (!pictures) await controlSurface(page, language, mode)
          const writes = await captureReviewWrites(page)
          await events(page, language)
          expect(writes).toEqual(scenario === "review decision"
            ? [reviewMarksRequests.comment, reviewMarksRequests.decision]
            : [])
        }

        const check = async (target: Page) => {
          if (original) compareReviewImages(original, await reviewImages(target, language, mode, screen))
          else await controlSurface(target, language, mode)
          if (events) await events(target, language)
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
