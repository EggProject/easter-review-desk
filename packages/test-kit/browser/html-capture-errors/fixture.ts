import { expect, type Page } from "@playwright/test"
import { Schema } from "effect"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { test as captureTest } from "../html-mark-capture/fixture.ts"
import { launchChromeWithExtension } from "../../src/browser/extension-loader.ts"

const decodeReview = Schema.decodeUnknownSync(Schema.toCodecJson(SnapshotResponse))
export const viewport = { width: 1400, height: 1300 }

export const test = captureTest.extend<{ refusedPage: Page }>({
  refusedPage: async ({ buildExtension, desk }, use) => {
    const loaded = await launchChromeWithExtension(buildExtension, 1)
    try {
      const page = await loaded.context.newPage()
      await page.setViewportSize(viewport)
      await page.goto(`chrome-extension://${loaded.extensionId}/options.html`)
      const address = page.getByLabel("A Desk szerver címe")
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
  const response = await page.request.get(new URL(`/api/reviews/${id}`, page.url()).href)
  expect(response.ok()).toBe(true)
  return decodeReview(await response.json()).markers
}
