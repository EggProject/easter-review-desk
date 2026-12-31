import { expect, test as base, type Locator, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { extension } from "../live-page-marks/config.ts"
import { startProductionDesk } from "../live-page-submit/service.ts"
import { deskTest } from "../review-flows/shared/service.ts"
import { pairs, prepare, requirePlatform, screenLaunch } from "./config.ts"

const artwork = new URL("../../../../docs/design/logo/opus/2/", import.meta.url)
const test = deskTest(base)

test.describe.configure({ mode: "parallel" })
test.beforeAll(() => { requirePlatform() })
test.use({ launchOptions: screenLaunch })

async function checkLogo(host: Locator, file: string) {
  const image = host.locator("image:visible")
  await expect(image).toBeVisible()
  const original = await readFile(new URL(file, artwork), "utf8")
  expect(await image.evaluate(async (element: SVGImageElement, expected) => {
    const displayed = new Image()
    displayed.src = element.href.baseVal
    await displayed.decode()
    // Vite can inline the mark, changing quotes and whitespace between tags.
    const parse = (text: string) => new DOMParser().parseFromString(
      text.replaceAll(/>\s+</g, "><"), "image/svg+xml",
    ).documentElement
    const response = await fetch(displayed.src)
    return response.ok && parse(expected).isEqualNode(parse(await response.text()))
  }, original), file).toBe(true)
}

for (const pair of pairs) {
  test(`${pair.folder} sidebar uses the approved wordmark and collapses to the mark`, async ({ page, deskUrl }) => {
    await prepare(page, pair)
    await page.goto(deskUrl)
    const logo = page.locator('[data-slot="sidebar-header"]').getByRole("img", { name: "Review Desk" })
    await expect(page.locator("html")).toHaveAttribute("data-theme", pair.theme)
    await expect(page.locator("html")).toHaveAttribute("data-mode", pair.mode)
    await checkLogo(logo, pair.mode === "dark" ? "logo-inverse.svg" : "logo.svg")
    await page.locator('header [data-sidebar="trigger"]').click()
    await checkLogo(logo, "mark.svg")
  })
}

interface Tab {
  readonly url?: string
  readonly favIconUrl?: string
}

type TabListener = (id: number, change: unknown, tab: Tab) => void
declare const chrome: {
  runtime: { getManifest(): unknown }
  tabs: {
    query(filter: { url: string }): Promise<Tab[]>
    onUpdated: { addListener(listener: TabListener): void; removeListener(listener: TabListener): void }
  }
}

// Check the icon Chrome actually selected for the tab, including a cached selection.
async function tabIcon(options: Page, desk: Page) {
  return options.evaluate(async url => {
    const ready = Promise.withResolvers<string>()
    const updated: TabListener = (_, __, tab) => {
      if (tab.url === url && tab.favIconUrl) ready.resolve(tab.favIconUrl)
    }
    chrome.tabs.onUpdated.addListener(updated)
    try {
      const [tab] = await chrome.tabs.query({ url })
      if (!tab) throw new Error("Missing Desk tab")
      return tab.favIconUrl || await ready.promise
    } finally {
      chrome.tabs.onUpdated.removeListener(updated)
    }
  }, desk.url())
}

async function readIcon(page: Page, path: string) {
  return page.evaluate(async url => {
    const response = await fetch(url)
    const image = new Image()
    image.src = url
    await image.decode()
    return {
      status: response.status, width: image.naturalWidth, height: image.naturalHeight,
      bytes: new Uint8Array(await response.arrayBuffer()).toBase64(),
    }
  }, path)
}

test("the fixture serves the same root icons as the production Desk", async ({ deskUrl, request }) => {
  const desk = await startProductionDesk()
  await withRelease(async () => {
    for (const path of ["/favicon.ico", "/icon.svg", "/apple-touch-icon.png"]) {
      const [asset, production] = await Promise.all([request.get(deskUrl + path), request.get(desk.url + path)])
      expect([asset.status(), production.status()], path).toEqual([200, 200])
      expect(await asset.body(), path).toEqual(await production.body())
    }
  }, desk.stop)
})

test("Chrome uses the approved tab, toolbar and extension icons", async ({ deskUrl }) => {
  const loaded = await launchChromeWithExtension(extension)
  await withRelease(async () => {
    const desk = await loaded.context.newPage()
    await desk.goto(deskUrl)
    const options = await loaded.context.newPage()
    await options.goto(`chrome-extension://${loaded.extensionId}/options.html`)
    const icons = ["/favicon.ico", "/icon.svg"]
    for (const path of [...icons, "/apple-touch-icon.png"]) {
      const rel = icons.includes(path) ? "icon" : "apple-touch-icon"
      await expect(desk.locator(`link[rel="${rel}"][href="${path}"]`)).toHaveCount(1)
      const icon = await readIcon(desk, path)
      expect(icon.status, path).toBe(200)
      if (path === "/icon.svg") {
        expect(icon.bytes).toBe(await readFile(new URL("mark.svg", artwork), "base64"))
      } else {
        const size = path === "/favicon.ico" ? 32 : 180
        expect([icon.width, icon.height], path).toEqual([size, size])
      }
    }

    const selected = await tabIcon(options, desk)
    expect(icons.map(path => new URL(path, deskUrl).href)).toContain(selected)
    const expected: Record<string, string> = {}
    for (const size of [16, 32, 48, 128]) {
      const path = `icon/${String(size)}.png`
      expected[size] = path
      expect(await readIcon(options, path), path).toEqual({
        status: 200, width: size, height: size,
        bytes: await readFile(new URL(`icon-${String(size)}.png`, artwork), "base64"),
      })
    }
    expect(await options.evaluate(() => chrome.runtime.getManifest())).toMatchObject({
      icons: expected, action: { default_icon: expected },
    })
  }, () => loaded.close())
})

test("extension headings show the shared mark in both modes of each theme", async () => {
  const loaded = await launchChromeWithExtension(extension)
  await withRelease(async () => {
    for (const pair of pairs) {
      const page = await loaded.context.newPage()
      await prepare(page, pair)
      for (const [entry, selector] of [["options", '[data-slot="card-title"]'], ["sidepanel", "header h1"]] as const) {
        await page.goto(`chrome-extension://${loaded.extensionId}/${entry}.html`)
        await expect(page.locator("html")).toHaveAttribute("data-theme", pair.theme)
        await expect(page.locator("html")).toHaveAttribute("data-mode", pair.mode)
        await checkLogo(page.locator(selector), "mark.svg")
      }
      await page.close()
    }
  }, () => loaded.close())
})
