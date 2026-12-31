import { contains, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { join } from "node:path"
import { product, extension, suite } from "./config.ts"
import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { startStaticServer } from "@easter-review-desk/browser-harness/browser/static-server"
import { dockedWidth, startFixturePage, waitForLiveContent } from "./harness.ts"
import { openPanel } from "./panel.ts"

const fixtures = fileURLToPath(new URL(".", import.meta.url))

declare const chrome: {
  sidePanel: { getPanelBehavior(): Promise<{ openPanelOnActionClick?: boolean }> }
}


test.beforeAll(() => {
  const build = prebuiltExtension(product)
  expect(build.status, "extension build exit code").toBe(0)
})

test("loads the worker, wires the toolbar action to the real side panel and records the headed environment", async () => {
  const manifest: unknown = JSON.parse(await readFile(join(extension, "manifest.json"), "utf8"))
  expect(manifest).toMatchObject({
    manifest_version: 3,
    action: { default_title: "Review Desk" },
    side_panel: { default_path: "sidepanel.html" },
    permissions: expect.arrayContaining(["sidePanel", "scripting"]),
  })

  const display = process.env.DISPLAY
  const image = process.env.REVIEW_DESK_BROWSER_IMAGE
  if (!display || !image) throw new Error("the headed display and browser image must be recorded")

  const server = await startStaticServer(fixtures)
  const loaded = await launchChromeWithExtension(extension, suite.scale)
  try {
    await pinChrome(loaded)
    const { page, worker, tabId } = await startFixturePage(loaded, server)
    expect(worker.url()).toBe(`chrome-extension://${loaded.extensionId}/background.js`)
    await waitForLiveContent(worker)

    const behavior = await worker.evaluate(() => chrome.sidePanel.getPanelBehavior())
    expect(behavior).toEqual({ openPanelOnActionClick: true })

    const opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    try {
      await page.bringToFront()
      const browser = loaded.context.browser()
      if (browser === null) throw new Error("the headed Chrome has no browser session")
      const session = await browser.newBrowserCDPSession()
      const targets = await session.send("Target.getTargets")
      const panelUrl = `chrome-extension://${loaded.extensionId}/sidepanel.html`
      expect(targets.targetInfos.map((info) => info.url)).toContain(panelUrl)
      expect(await rendered(opened.panel, () => opened.panel.evaluate("document.body.innerText"), contains("Review Desk"))).toContain("Review Desk")
      expect(
        await opened.panel.evaluate(
          '[...document.querySelectorAll("button")].some((button) => button.textContent?.trim() === "Jelölés rajzolása")',
        ),
      ).toBe(true)

      const record = {
        chrome: browser.browserType().executablePath(),
        version: browser.version(),
        image,
        platform: `${process.platform}/${process.arch}`,
        display,
        deviceScaleFactor: suite.scale,
        environment: "headed Chrome on Xvfb",
        panel: { url: panelUrl, width: await dockedWidth(opened.panel) },
      }
      console.log(`live-page-marks headed environment ${JSON.stringify(record)}`)
    } finally {
      await opened.close()
    }
  } finally {
    await loaded.close()
    await server.close()
  }
})
