import { mkdir, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { chromium, expect, type Page, type Worker } from "@playwright/test"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { writeExtensionTheme } from "@easter-review-desk/browser-harness/browser/theme"
import { extension, suite, viewport } from "../live-page-marks/config.ts"
import { tabIdFor, waitForLiveContent, workerFor } from "../live-page-marks/harness.ts"
import { suite as submit, viewport as windowSize } from "./config.ts"
import { startCountedServer } from "./counted-server.ts"
import { openPanel, type Panel } from "./panel.ts"
import { joinDeskAndChrome, startDeskService, type DeskService } from "./service.ts"

export interface LiveFixture {
  loaded: ChromeWithExtension
  panel: Panel
  page: Page
  stale: Page
  worker: Worker
  service: DeskService
}

export async function activate(panel: Panel, page: Page): Promise<void> {
  await page.bringToFront()
  const id = await panel.evaluate("chrome.tabs.query({active:true,currentWindow:true}).then(([tab]) => tab.id)")
  const active = () => panel.evaluate(`({
    id: Number(document.querySelector('main')?.dataset.tabId),
    url: document.querySelector('[data-slot=panel-header] p')?.textContent
  })`)
  const expected = { id, url: page.url() }
  expect(await rendered(panel, active, matches(expected))).toEqual(expected)
}

export async function withLivePanel(run: (fixture: LiveFixture) => Promise<void>, options?: { restoreHistory: boolean }): Promise<void> {
  const cart = await startCountedServer(fileURLToPath(new URL("../live-page-marks/", import.meta.url)))
  await withRelease(async () => {
    // The native panel loses space to Chrome's toolbar. Keep the host viewport
    // taller than the emulated panel so the screenshot includes its last row.
    const { service, loaded: context } = await joinDeskAndChrome(startDeskService(), chromium.launchPersistentContext("", {
      headless: true,
      channel: submit.headlessChannel,
      args: [submit.debugArg],
      ignoreDefaultArgs: options?.restoreHistory ? [submit.ignoreArg, submit.historyExcludedArgument] : [submit.ignoreArg],
      viewport: windowSize,
      deviceScaleFactor: suite.scale,
    }))
    await withRelease(async () => {
      // Load one cart before installation, the other only after the content script is registered.
      const stale = await context.newPage()
      await stale.goto(`${cart.url}/index.html`)
      const browser = context.browser()
      if (!browser) throw new Error("Missing Chrome browser session")
      const cdp = await browser.newBrowserCDPSession()
      const { id } = await withRelease(() => cdp.send("Extensions.loadUnpacked", { path: extension }), () => cdp.detach())
      const worker = await workerFor(context, id)
      await waitForLiveContent(worker)
      const loaded = { context, extensionId: id, close: () => context.close() }
      // Both sides of the UX comparisons use the default extension theme.
      await writeExtensionTheme(context, id, themeConfig.default)
      const opened = await openPanel(context, id, await tabIdFor(worker, cart.url))
      await withRelease(async () => {
        const { panel } = opened
        await panel.setMetrics(suite.panelWidth, suite.height, suite.scale)
        const page = await context.newPage()
        await page.goto(`${cart.url}/index.html?draft=cart`)
        await activate(panel, page)
        await run({ loaded, panel, page, stale, worker, service })
      }, () => opened.close())
    }, () => Promise.all([context.close(), service.stop()]))
  }, () => cart.close())
}

const after = new URL(`../../../../docs/evidence/issue-${String(submit.uxEvidenceIssue)}/after/`, import.meta.url)

export async function panelShot(panel: Panel, name: string): Promise<void> {
  await panel.movePoint(0, 0)
  await panel.evaluate(`(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map(image => image.decode()))
    for (const animation of document.getAnimations()) {
      if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish()
    }
  })()`)
  await mkdir(after, { recursive: true })
  await writeFile(new URL(`${name}.png`, after), await panel.screenshot())
}

export async function pageShot(page: Page, name: string): Promise<void> {
  await page.setViewportSize(viewport)
  await mkdir(after, { recursive: true })
  await writeFile(new URL(`${name}.png`, after), await page.screenshot({ animations: "disabled", caret: "hide" }))
}
