import { rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { options } from "./config.ts"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { test as base, pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

const repository = fileURLToPath(new URL("../../../../", import.meta.url))
const extensionPath = "apps/extension"
const product = join(repository, extensionPath)
const decodeService = Schema.decodeUnknownSync(Schema.Struct({
  origin: Schema.String, htmlOrigin: Schema.String,
  ids: Schema.Struct({ scroll: Schema.String, pair: Schema.String, anchors: Schema.String, variants: Schema.String }),
}))

declare const chrome: {
  tabs: {
    query(query: { active: boolean }): Promise<Array<{ id?: number }>>
    setZoom(id: number, factor: number): Promise<void>
  }
}

declare global {
  interface Window {
    captureTrace: {
      requests: number; ready: number; frameMessages: number; cancellations: number
      overlay?: ShadowRoot
      down?: { x: number; y: number }
      up?: { x: number; y: number }
    }
  }
}

export const test = base.extend<{
  getDesk: () => Promise<ReturnType<typeof decodeService>>
  desk: ReturnType<typeof decodeService>
  chromePage: Page
}, { buildExtension: string }>({
  buildExtension: [async ({}, use) => {
    await use(join(product, shared.extensionBuild))
  }, { scope: "worker" }],
  // Start the isolated server before launching Chrome. Only the options form needs its URL.
  getDesk: async ({}, use) => {
    const startup = Promise.allSettled([startService(fileURLToPath(new URL("serve.ts", import.meta.url)))])
    try {
      await use(async () => {
        const [result] = await startup
        if (result.status === "rejected") throw result.reason
        return decodeService(result.value.line)
      })
    } finally {
      const [result] = await startup
      if (result.status === "fulfilled") await result.value.stop()
    }
  },
  desk: async ({ getDesk }, use) => {
    await use(await getDesk())
  },
  chromePage: async ({ getDesk, buildExtension }, use) => {
    const loaded = await launchChromeWithExtension(buildExtension, options.deviceScaleFactor)
    try {
      await pinChrome(loaded)
      const page = await loaded.context.newPage()
      page.on("pageerror", (error) => { console.error(error) })
      await page.emulateMedia({ colorScheme: options.colorScheme })
      await page.setViewportSize(options.viewport)
      await page.goto(`chrome-extension://${loaded.extensionId}/options.html`)
      const desk = await getDesk()
      await page.getByLabel("A Desk szerver címe").fill(desk.origin)
      await page.getByRole("button", { name: "Mentés" }).click()
      await page.reload()
      await expect(page.getByLabel("A Desk szerver címe")).toHaveValue(desk.origin)
      await page.addInitScript(() => {
        window.captureTrace = { requests: 0, ready: 0, frameMessages: 0, cancellations: 0 }
        window.addEventListener("pointercancel", (event) => {
          if (event.isTrusted) window.captureTrace.cancellations += 1
        }, { capture: true })
        window.addEventListener("pointerdown", (event) => {
          if (event.isTrusted) window.captureTrace.down = { x: event.clientX, y: event.clientY }
        }, { capture: true })
        window.addEventListener("pointerup", (event) => {
          if (event.isTrusted) window.captureTrace.up = { x: event.clientX, y: event.clientY }
        }, { capture: true })
        const attachShadow: unknown = Object.getOwnPropertyDescriptor(Element.prototype, "attachShadow")?.value
        Element.prototype.attachShadow = function (init) {
          if (typeof attachShadow !== "function") throw new Error("Missing browser shadow support")
          const root: unknown = Reflect.apply(attachShadow, this, [init])
          if (!(root instanceof ShadowRoot)) throw new Error("Missing frame overlay root")
          if (this.localName === "desk-marks-layer") window.captureTrace.overlay = root
          return root
        }
        window.addEventListener("message", ({ source, data }: MessageEvent<unknown>) => {
          if (typeof data !== "object" || data === null) return
          if (window.parent !== window && source === window.parent && "desk" in data) {
            window.captureTrace.frameMessages += 1
          }
          if (source !== window || !("reviewDesk" in data)) return
          if (data.reviewDesk === "capture") window.captureTrace.requests += 1
          if (data.reviewDesk === "ready") window.captureTrace.ready += 1
        })
      })
      await use(page)
    } finally {
      await loaded.close()
    }
  },
})

export async function openReview(page: Page, desk: ReturnType<typeof decodeService>, key: keyof typeof desk.ids) {
  await page.goto(`${desk.origin}/?review=${desk.ids[key]}`)
  await page.bringToFront()
  if (key !== "variants") expect(await rendered(page, () => page.evaluate(() => window.captureTrace.ready), value => value > 0)).toBeGreaterThan(0)
}

export async function zoomTab(page: Page, factor: number) {
  const context = page.context()
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker")
  await worker.evaluate(async (zoom) => {
    const [tab] = await chrome.tabs.query({ active: true })
    if (tab?.id === undefined) throw new Error("Cannot zoom an inactive review")
    await chrome.tabs.setZoom(tab.id, zoom)
  }, factor)
}
