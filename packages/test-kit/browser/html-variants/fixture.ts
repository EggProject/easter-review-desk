import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { options as settings } from "./config.ts"
import { expect } from "@playwright/test"
import { test as base, pinTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

const decodeService = Schema.decodeUnknownSync(
  Schema.Struct({
    desk: Schema.String,
    viewer: Schema.String,
    htmlOrigin: Schema.String,
    reviewId: Schema.String,
  })
)

export interface HtmlVariantsFixture {
  readonly reviewId: string
  open(options?: { entry?: "invalid" }): Promise<void>
  bundleUrl(optionId: "a" | "b" | "c"): string
  readReview(): Promise<unknown>
  readonly writes: string[]
}

export const test = base.extend<{
  fixture: HtmlVariantsFixture
  isolatedBrowser: boolean
}>({
  isolatedBrowser: [false, { option: true }],
  context: async (
    {
      context,
      isolatedBrowser,
      playwright,
      launchOptions,
      headless,
      viewport,
      deviceScaleFactor,
      colorScheme,
      locale,
      timezoneId,
    },
    use
  ) => {
    if (!isolatedBrowser) {
      await use(context)
      return
    }
    const isolatedBrowserInstance = await playwright.chromium.launch({
      ...launchOptions,
      headless,
    })
    try {
      const isolatedContext = await isolatedBrowserInstance.newContext({
        viewport,
        deviceScaleFactor,
        colorScheme,
        locale,
        timezoneId,
      })
      try {
        await pinTheme(isolatedContext)
        await use(isolatedContext)
      } finally {
        await isolatedContext.close()
      }
    } finally {
      await isolatedBrowserInstance.close()
    }
  },
  fixture: async ({ page, request }, use) => {
    const service = await startService(
      "packages/test-kit/browser/html-variants/serve.ts"
    )
    try {
      const { desk, viewer, htmlOrigin, reviewId } = decodeService(service.line)
      const deskOrigin = new URL(desk).origin
      const viewerOrigin = new URL(viewer).origin
      const writes: string[] = []

      page.on("pageerror", (error) => {
        console.error("PAGEERROR:", error)
      })
      page.on("console", (message) => {
        if (message.type() === "error") console.error("CONSOLE ERROR:", message.text())
      })
      page.on("request", (req) => {
        const url = new URL(req.url())
        if (url.pathname.startsWith("/api/") && req.method() !== "GET") {
          writes.push(`${req.method()} ${url.pathname}`)
        }
      })

      // The frame bootstrap validates requests against deskOrigin, so load the fixture from it.
      await page.route(`${deskOrigin}/**`, async (route) => {
        const url = new URL(route.request().url())
        if (url.pathname === "/favicon.ico") {
          await route.fulfill({ status: 204 })
          return
        }
        if (
          url.pathname === "/" ||
          url.pathname.startsWith("/assets/") ||
          url.pathname === eventsRoutes.stream ||
          url.pathname === "/fixture/config"
        ) {
          await route.continue({
            url: new URL(url.pathname + url.search, viewerOrigin).href,
          })
          return
        }
        await route.continue()
      })

      await use({
        reviewId,
        open: async (options) => {
          const params = new URLSearchParams({ review: reviewId })
          if (options?.entry) params.set("entry", options.entry)
          await page.goto(
            new URL(`/?${params.toString()}`, deskOrigin).href,
            { waitUntil: "domcontentloaded" }
          )
          await page.waitForSelector(
            `[data-testid="fixture-screen"][data-review-id="${reviewId}"]`
          )
        },
        bundleUrl: (optionId) =>
          new URL(
            `/html/${encodeURIComponent(reviewId)}/1/${optionId}/index.html`,
            htmlOrigin
          ).href,
        readReview: async () => {
          const response = await request.get(
            new URL(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(reviewId)), deskOrigin)
              .href
          )
          expect(response.ok()).toBe(true)
          const body: unknown = await response.json()
          return body
        },
        writes,
      })
    } finally {
      await page.unrouteAll({ behavior: settings.unrouteBehavior })
      await page.close()
      await service.stop()
    }
  },
})
