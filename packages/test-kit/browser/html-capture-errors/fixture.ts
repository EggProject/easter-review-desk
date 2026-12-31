import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { config as frameConfig, viewport } from "../frame-messages/config.ts"
import { expect, type Page } from "@playwright/test"
import { pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { test as captureTest } from "../html-mark-capture/fixture.ts"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"

const decodeReview = Schema.decodeUnknownSync(Schema.toCodecJson(SnapshotResponse))
export { viewport }

export const test = captureTest.extend<{ refusedPage: Page }>({
  refusedPage: async ({ buildExtension, getDesk }, use) => {
    const loaded = await launchChromeWithExtension(buildExtension, frameConfig.deviceScaleFactor)
    try {
      await pinChrome(loaded)
      const page = await loaded.context.newPage()
      await page.setViewportSize(viewport)
      await page.goto(`chrome-extension://${loaded.extensionId}/options.html`)
      const address = page.getByLabel("A Desk szerver címe")
      const desk = await getDesk()
      await address.fill(desk.htmlOrigin)
      await page.getByRole("button", { name: "Mentés" }).click()
      await page.reload()
      await expect(address).toHaveValue(desk.htmlOrigin)
      await use(page)
    } finally {
      await loaded.close()
    }
  },
})

export async function savedMarkers(page: Page, id: string) {
  const response = await page.request.get(new URL(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(id)), page.url()).href)
  expect(response.ok()).toBe(true)
  return decodeReview(await response.json()).markers
}
