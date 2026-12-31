import { expect, test as raw } from "@playwright/test"
import { batch } from "@easter-review-desk/test-fixtures/review-flows/batch/batch"
import { batchUpload, readBatch, seedBatch } from "@easter-review-desk/test-fixtures/review-flows/batch/seed"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { parts } from "../review-flows/batch/scenes.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { requirePlatform, screenLaunch, settings } from "./config.ts"
import { beforeSnapshot, holdFrames, playMoments } from "./probes/splash.ts"

const test = seededTest(async url => seedBatch(url, await batchUpload()), batch.clock, raw)
test.describe.configure({ mode: "parallel" })
test.beforeAll(() => { requirePlatform() })
test.use({ launchOptions: screenLaunch, deviceScaleFactor: settings.splash.deskScale })

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`a direct batch link focuses the title only after splash removal (${reducedMotion})`, async ({ page, deskUrl, seed }) => {
    const animated = reducedMotion === "no-preference"
    await page.emulateMedia({ reducedMotion })
    const url = deskUrl + "/?review=" + encodeURIComponent(seed.reviewId)
    const probe = await beforeSnapshot(page, url, { pause: animated, screen: "#root [data-batch-detail]" })
    await withRelease(async () => {
      expect(await probe.evaluate(state => state.ready)).toBe(true)
      const { detail, heading } = parts(page)
      const title = page.locator("section header h1")
      if (animated) {
        // The covered button is absent from the accessibility tree. Wait for the picture to unlock approval.
        await expect(detail.locator("button").filter({ hasText: /Rendben\s*A/ })).toBeEnabled()
        await expect(title).not.toBeFocused()
        await page.keyboard.press("a")
        const frames = await page.evaluateHandle(holdFrames)
        await probe.evaluate(state => { state.holdLine(0) })
        await playMoments(probe, frames, [0, Infinity])
      }
      expect(await probe.evaluate(state => state.removed)).toEqual(animated
        ? ["ready", "opened", "crumpling", "removed"] : ["ready", "removed"])
      await expect(title).toBeFocused()
      await expect(heading).toHaveText(batch.firstHeading)
      const review = await readBatch(deskUrl, seed.reviewId)
      expect(review.frames.filter(frame => frame.verdict !== undefined).map(frame => frame.id)).toEqual(batch.approved)
      await expect(detail.getByRole("button", { name: "Rendben A" })).toBeEnabled()
      await page.keyboard.press("a")
      await expect(heading).toHaveText(batch.secondHeading)
      const saved = await readBatch(deskUrl, seed.reviewId)
      expect(saved.frames.find(frame => frame.id === batch.first)?.verdict).toBe("ok")
    }, () => probe.dispose())
  })
}
