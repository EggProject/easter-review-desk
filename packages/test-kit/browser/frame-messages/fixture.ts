import { expect, test as base, type Page } from "@playwright/test"
import { Schema } from "effect"
import { startService } from "../../src/browser/service.ts"

const decodeService = Schema.decodeUnknownSync(Schema.Struct({
  desk: Schema.String,
  viewer: Schema.String,
  htmlOrigin: Schema.String,
  reviewId: Schema.String,
  original: Schema.String,
}))

type FrameFixture = {
  open(): Promise<void>
  state(): Promise<{ review: unknown; stored: unknown }>
  bundleUrl(path: string): string
  holdSecond(): Promise<void>
  releaseSecond(): Promise<void>
  original: string
  writes: string[]
}

export const test = base.extend<{ fixture: FrameFixture }>({
  fixture: async ({ page, request }, use) => {
    const service = await startService("packages/test-kit/browser/frame-messages/serve.ts")
    try {
      const { desk, viewer, htmlOrigin, reviewId, original } = decodeService(service.line)
      const snapshotUrl = new URL(`/api/reviews/${reviewId}`, desk).href
      const stateUrl = new URL(`/fixture/state/${reviewId}`, desk).href
      const state = async () => {
        const [snapshot, stored] = await Promise.all([request.get(snapshotUrl), request.get(stateUrl)])
        expect(snapshot.ok()).toBe(true)
        expect(stored.ok()).toBe(true)
        const review: unknown = await snapshot.json()
        const persisted: unknown = await stored.json()
        return { review, stored: persisted }
      }
      const writes: string[] = []
      page.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith("/api/") && request.method() !== "GET") {
          writes.push(request.method() + " " + request.url())
        }
      })
      await use({
        open: async () => {
          await page.goto(viewer, { waitUntil: "domcontentloaded" })
          await expect(page.getByTestId("html-viewer")).toBeVisible()
        },
        state,
        bundleUrl: (path) => new URL(`/html/${reviewId}/1/${path}`, htmlOrigin).href,
        holdSecond: async () => {
          expect((await request.post(new URL("/fixture/second", viewer).href)).status()).toBe(204)
        },
        releaseSecond: async () => {
          expect((await request.delete(new URL("/fixture/second", viewer).href)).status()).toBe(204)
        },
        original, writes,
      })
    } finally {
      await service.stop()
    }
  },
})

export function pane(page: Page, side: "a" | "b") {
  const iframe = page.locator(`[data-html-pane="${side}"] iframe`)
  return { iframe, frame: iframe.contentFrame(), rows: page.locator(`[data-html-mark-side="${side}"]`) }
}
