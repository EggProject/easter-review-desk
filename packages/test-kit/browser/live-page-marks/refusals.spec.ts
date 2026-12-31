import { contains, matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { startStore, storeHost } from "./store.ts"
import { product, extension, suite } from "./config.ts"
import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { BrowserContext, Page, Worker } from "@playwright/test"
import { pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { startStaticServer } from "@easter-review-desk/browser-harness/browser/static-server"
import { countCaptures, readMarks, startFixturePage } from "./harness.ts"
import { openPanel } from "./panel.ts"
import type { OpenedPanel } from "./panel.ts"

declare const chrome: {
  tabs: {
    query(query: { active: boolean; currentWindow: boolean }): Promise<Array<{ id?: number }>>
  }
}

const fixtures = fileURLToPath(new URL(".", import.meta.url))
const otherExtension = fileURLToPath(new URL("./other-extension/", import.meta.url))


test.beforeAll(() => {
  const build = prebuiltExtension(product)
  expect(build.status, "extension build exit code").toBe(0)
})

async function activeTabId(worker: Worker): Promise<number> {
  const id = await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    return tab?.id
  })
  if (id === undefined) throw new Error("no active tab")
  return id
}

async function activate(opened: OpenedPanel, worker: Worker, page: Page): Promise<number> {
  await page.bringToFront()
  const id = await activeTabId(worker)
  expect(await rendered(opened.panel, () => opened.panel.evaluate('document.querySelector(\'[data-slot="live-panel"]\')?.dataset.tabId ?? ""'), matches(String(id))))
    .toBe(String(id))
  return id
}

async function captureProbe(opened: OpenedPanel, tabId: number): Promise<unknown> {
  return opened.panel.evaluate(
    `chrome.runtime.sendMessage({ live: "capture", id: "refusal-probe", tabId: ${String(tabId)} })`,
  )
}

test("starts no picture and no mark on the Kosár fixture without a panel action", async () => {
  const server = await startStaticServer(fixtures)
  const loaded = await launchChromeWithExtension(extension, suite.scale)
  try {
    await pinChrome(loaded)
    const { page, tabId } = await startFixturePage(loaded, server)
    const opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    try {
      await page.bringToFront()
      expect(await rendered(opened.panel, () => opened.panel.evaluate("document.body.innerText"), contains(server.url))).toContain(server.url)
      const captures = await countCaptures(loaded.context, loaded.extensionId)

      await page.locator("#cart-count").click()
      await expect(page.locator("body")).toHaveAttribute("data-cart-clicks", "1")
      const row = await page.locator("#apple").boundingBox()
      if (!row) throw new Error("the apple row is missing")
      await page.mouse.move(row.x + 24, row.y + 12)
      await page.mouse.down()
      await page.mouse.move(row.x + row.width - 24, row.y + row.height - 12, { steps: suite.dragSteps })
      await page.mouse.up()

      expect(await readMarks(opened.panel)).toEqual([])
      expect(await opened.panel.evaluate('document.querySelectorAll("[data-slot=mark] img").length')).toBe(0)
      expect(
        await opened.panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\') === null'),
      ).toBe(true)
      expect(await captures()).toBe(0)
    } finally {
      await opened.close()
    }
  } finally {
    await loaded.close()
    await server.close()
  }
})

test("gives zero pictures on a Chrome page, the Chrome Web Store and another extension's page", async () => {
  await using store = await startStore()
  const server = await startStaticServer(fixtures)
  const loaded = await launchChromeWithExtension(extension, suite.scale, store.args)
  try {
    await pinChrome(loaded)
    const { page, worker, tabId } = await startFixturePage(loaded, server)
    const opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    try {
      await page.bringToFront()
      expect(await rendered(opened.panel, () => opened.panel.evaluate("document.body.innerText"), contains(server.url))).toContain(server.url)
      const captures = await countCaptures(loaded.context, loaded.extensionId)

      const cases: Array<{ name: string; expectUrl: RegExp; open(pages: BrowserContext): Promise<Page> }> = [
        {
          name: "the Chrome Web Store",
          expectUrl: /^https:\/\/chromewebstore\.google\.com\//,
          async open(context) {
            const tab = await context.newPage()
            const url = `https://${storeHost}/detail/review-desk/abc`
            await tab.goto(url, { waitUntil: "domcontentloaded" })
            expect(await tab.title()).toBe("Review Desk fixture")
            expect(new URL(tab.url()).hostname).toBe("chromewebstore.google.com")
            return tab
          },
        },
        {
          name: "a Chrome page",
          expectUrl: /^chrome:\/\/extensions/,
          async open(context) {
            const tab = await context.newPage()
            await tab.goto("chrome://extensions")
            return tab
          },
        },
        {
          name: "another extension's page",
          expectUrl: /^chrome-extension:\/\//,
          async open(context) {
            const browser = context.browser()
            if (browser === null) throw new Error("no browser session")
            const session = await browser.newBrowserCDPSession()
            const { id } = await session.send("Extensions.loadUnpacked", {
              path: otherExtension,
            })
            const tab = await context.newPage()
            await tab.goto(`chrome-extension://${id}/page.html`)
            return tab
          },
        },
      ]

      for (const item of cases) {
        const tab = await item.open(loaded.context)
        const id = await activate(opened, worker, tab)
        expect(tab.url(), `${item.name}: active tab address`).toMatch(item.expectUrl)
        expect(
          await opened.panel.evaluate(
            '[...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Jelölés rajzolása")?.disabled ?? false',
          ),
          `${item.name}: marking disabled`,
        ).toBe(true)
        expect(await captureProbe(opened, id), `${item.name}: capture request`).toEqual({
          live: "refused",
          id: "refusal-probe",
          reason: "restricted",
        })
        expect(await readMarks(opened.panel), `${item.name}: marks`).toEqual([])
        expect(await opened.panel.evaluate('document.querySelectorAll("img").length'), `${item.name}: pictures`).toBe(0)
        expect(await captures(), `${item.name}: captured pictures`).toBe(0)
      }
    } finally {
      await opened.close()
    }
  } finally {
    await server.close()
  }
})
