import { spawnSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { launchChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { startStaticServer } from "../../src/browser/static-server.ts"
import { startFixturePage, waitForLiveContent } from "./harness.ts"
import { openPanel } from "./panel.ts"

const product = fileURLToPath(new URL("../../../../docs/extension/product/", import.meta.url))
const extension = fileURLToPath(new URL("../../../../docs/extension/product/.output/chrome-mv3/", import.meta.url))
const fixtures = fileURLToPath(new URL(".", import.meta.url))

declare const chrome: {
  sidePanel: { getPanelBehavior(): Promise<{ openPanelOnActionClick?: boolean }> }
}

test.setTimeout(120000)

test.beforeAll(() => {
  const build = spawnSync("bun", ["run", "build"], { cwd: product, stdio: "inherit" })
  if (build.error) throw build.error
  expect(build.status, "extension build exit code").toBe(0)
})

test("loads the worker, wires the toolbar action to the real side panel and records the headed environment", async () => {
  const manifest: unknown = JSON.parse(await readFile(new URL("../../../../docs/extension/product/.output/chrome-mv3/manifest.json", import.meta.url), "utf8"))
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
  const loaded = await launchChromeWithExtension(extension, 1)
  try {
    const { worker, tabId } = await startFixturePage(loaded, server)
    expect(worker.url()).toBe(`chrome-extension://${loaded.extensionId}/background.js`)
    await waitForLiveContent(worker)

    const behavior = await worker.evaluate(() => chrome.sidePanel.getPanelBehavior())
    expect(behavior).toEqual({ openPanelOnActionClick: true })

    const opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    try {
      const browser = loaded.context.browser()
      if (browser === null) throw new Error("the headed Chrome has no browser session")
      const session = await browser.newBrowserCDPSession()
      const targets = await session.send("Target.getTargets")
      const panelUrl = `chrome-extension://${loaded.extensionId}/sidepanel.html`
      expect(targets.targetInfos.map((info) => info.url)).toContain(panelUrl)
      await expect.poll(() => opened.panel.evaluate("document.body.innerText")).toContain("Review Desk")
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
        deviceScaleFactor: 1,
        environment: "headed Chrome on Xvfb",
        panel: { url: panelUrl, width: (await opened.panel.size()).width },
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
