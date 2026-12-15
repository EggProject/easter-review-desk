import { execFileSync } from "node:child_process"
import { cp, mkdir, mkdtemp, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test as base, type Page } from "@playwright/test"
import { Schema } from "effect"
import { launchChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { startService } from "../../src/browser/service.ts"

const repository = fileURLToPath(new URL("../../../../", import.meta.url))
const extensionPath = "docs/extension/product"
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
  desk: ReturnType<typeof decodeService>
  chromePage: Page
}, { buildExtension: string }>({
  buildExtension: [async ({}, use) => {
    const folder = await mkdtemp(join(tmpdir(), "desk-capture-extension-"))
    const project = join(folder, extensionPath)
    try {
      await mkdir(project, { recursive: true })
      await Promise.all([
        symlink(join(repository, "node_modules"), join(folder, "node_modules"), "dir"),
        symlink(join(repository, "scripts"), join(folder, "scripts"), "dir"),
        symlink(join(product, "node_modules"), join(project, "node_modules"), "dir"),
        cp(join(repository, "tsconfig.base.json"), join(folder, "tsconfig.base.json")),
        ...["entrypoints", "lib", "package.json", "tsconfig.json", "wxt.config.ts"].map((item) =>
          cp(join(product, item), join(project, item), { recursive: true })),
      ])
      execFileSync("bun", ["run", "build"], { cwd: project, stdio: ["ignore", "pipe", "pipe"] })
      await use(join(project, ".output", "chrome-mv3"))
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }, { scope: "worker" }],
  desk: async ({}, use) => {
    const service = await startService(fileURLToPath(new URL("serve.ts", import.meta.url)))
    try {
      await use(decodeService(service.line))
    } finally {
      await service.stop()
    }
  },
  chromePage: async ({ desk, buildExtension }, use) => {
    const loaded = await launchChromeWithExtension(buildExtension, 1)
    try {
      const page = await loaded.context.newPage()
      page.on("pageerror", (error) => { console.error(error) })
      page.setDefaultTimeout(7500)
      await page.emulateMedia({ colorScheme: "light" })
      await page.setViewportSize({ width: 1400, height: 1300 })
      await page.goto(`chrome-extension://${loaded.extensionId}/options.html`)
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
  if (key !== "variants") await expect.poll(() => page.evaluate(() => window.captureTrace.ready)).toBeGreaterThan(0)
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
