import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { expect } from "@playwright/test"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

const decodeService = Schema.decodeUnknownSync(Schema.Struct({ origin: Schema.String, reviewId: Schema.String }))
const decodeReview = Schema.decodeUnknownSync(Schema.toCodecJson(SnapshotResponse))

export interface VariantMarksDesk {
  readonly reviewId: string
  open(): Promise<void>
  readReview(): Promise<ReturnType<typeof decodeReview>>
  readonly writes: string[]
}

export const test = base.extend<{ desk: VariantMarksDesk }>({
  desk: async ({ page, request }, use) => {
    const service = await startService("packages/test-kit/browser/html-variants/marks-serve.ts")
    try {
      const { origin, reviewId } = decodeService(service.line)
      const writes: string[] = []
      page.on("pageerror", (error) => { console.error("PAGEERROR:", error) })
      page.on("request", (sent) => {
        const url = new URL(sent.url())
        if (url.pathname.startsWith("/api/") && sent.method() !== "GET") writes.push(`${sent.method()} ${url.pathname}`)
      })
      await use({
        reviewId,
        open: async () => {
          await page.goto(new URL(`/?review=${encodeURIComponent(reviewId)}`, origin).href)
          await expect(page.getByRole("button", { name: /nagyítása$/ })).toHaveCount(3)
        },
        readReview: async () => {
          const response = await request.get(new URL(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(reviewId)), origin).href)
          expect(response.ok()).toBe(true)
          return decodeReview(await response.json())
        },
        writes,
      })
    } finally {
      await service.stop()
    }
  },
})
