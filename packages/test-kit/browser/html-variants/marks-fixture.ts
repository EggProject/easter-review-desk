import { reviewsRoutes } from "@easter-review-desk/contract/http/reviews/group"
import { expect } from "@playwright/test"
import { test as base } from "../../src/browser/pinned-theme.ts"
import { Schema } from "effect"
import { SnapshotResponse } from "@easter-review-desk/contract/http/reviews/responses"
import { startService } from "../../src/browser/service.ts"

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
