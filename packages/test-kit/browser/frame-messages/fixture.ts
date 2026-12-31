import { expect, type Page } from "@playwright/test"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { provideCaptureHandshake } from "./capture-handshake.ts"

const decodeService = Schema.decodeUnknownSync(Schema.Struct({
  desk: Schema.String,
  viewer: Schema.String,
  htmlOrigin: Schema.String,
  reviewId: Schema.String,
  original: Schema.String,
}))

type FrameFixture = {
  open(view?: "shared"): Promise<void>
  upload(kind: "review" | "round"): Promise<string>
  decide(): Promise<void>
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
      await provideCaptureHandshake(page)
      const deskOrigin = new URL(desk).origin
      const viewerOrigin = new URL(viewer).origin
      const snapshotUrl = new URL(`/api/reviews/${reviewId}`, deskOrigin).href
      const stateUrl = new URL(`/fixture/state/${reviewId}`, deskOrigin).href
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

      let secondGate: Promise<void> | undefined
      let releaseSecondGate: (() => void) | undefined

      // The frame bootstrap names the desk origin, so the fixture page must load from it.
      await page.route(`${deskOrigin}/**`, async (route) => {
        const url = new URL(route.request().url())
        if (url.pathname === "/favicon.ico") {
          await route.fulfill({ status: 204 })
          return
        }
        if (url.pathname === "/" || url.pathname.startsWith("/assets/") || url.pathname === "/api/events") {
          await route.continue({ url: new URL(url.pathname + url.search, viewerOrigin).href })
          return
        }
        await route.continue()
      })
      await page.route("**/new/index.html", async (route) => {
        await secondGate
        await route.continue()
      })

      await use({
        open: async (view) => {
          await page.goto(new URL(view ? "/?shared" : "/", deskOrigin).href, { waitUntil: "domcontentloaded" })
          await expect(page.getByTestId("html-viewer")).toBeVisible()
          // The viewer mounts before the iframe leaves its initial blank document.
          await expect(pane(page, "a").frame.locator("#target")).toBeAttached()
          if (!secondGate) await expect(pane(page, "b").frame.locator("#target")).toBeAttached()
        },
        upload: async (kind) => {
          const response = await request.post(new URL("/" + kind, viewerOrigin).href)
          expect(response.ok()).toBe(true)
          const result = Schema.decodeUnknownSync(Schema.Struct({ reviewId: Schema.String, round: Schema.Int }))(await response.json())
          expect(result.reviewId === reviewId).toBe(kind === "round")
          expect(result.round).toBe(kind === "round" ? 2 : 1)
          return new URL(`/html/${result.reviewId}/${String(result.round)}/old/index.html`, htmlOrigin).href
        },
        decide: async () => {
          const response = await request.post(new URL("/decide", viewerOrigin).href)
          expect(response.status()).toBe(204)
        },
        state,
        bundleUrl: (path) => new URL(`/html/${reviewId}/1/${path}`, htmlOrigin).href,
        holdSecond: () => {
          secondGate = new Promise<void>((resolve) => { releaseSecondGate = resolve })
          return Promise.resolve()
        },
        releaseSecond: () => {
          releaseSecondGate?.()
          secondGate = undefined
          releaseSecondGate = undefined
          return Promise.resolve()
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
