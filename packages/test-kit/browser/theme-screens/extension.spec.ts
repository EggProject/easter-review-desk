import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, test } from "@playwright/test"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { extension } from "../live-page-marks/config.ts"
import { screenPairs, requirePlatform } from "./config.ts"
import { showOptions } from "./scenes/extension-options.ts"
import { installPanel } from "./scenes/extension-panel.ts"

test.describe.configure({ mode: "parallel" })

test.beforeAll(() => { requirePlatform() })

test("both extension pages start dark without a saved theme or a CSP violation", async () => {
  const chrome = await launchChromeWithExtension(extension, null, [], "light")
  try {
    const page = await chrome.context.newPage()
    const violations: string[] = []
    page.on("console", (message) => {
      if (/content security policy|^CSP:/i.test(message.text())) violations.push(message.text())
    })
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        console.error("CSP:", event.violatedDirective)
      })
    })
    for (const entry of ["options", "sidepanel"]) {
      await page.goto(`chrome-extension://${chrome.extensionId}/${entry}.html`)
      await expect(page.locator("#root > *").first()).toBeAttached()
      expect(violations, entry).toEqual([])
      await expect(page.locator("head script").first()).toHaveAttribute("src", "/theme-boot.js")
      await expect(page.locator("html")).toHaveAttribute("data-theme", themeConfig.default)
      await expect(page.locator("html")).toHaveAttribute("data-mode", "dark")
      expect(await page.evaluate(key => localStorage.getItem(key), themeConfig.storageKey)).toBeNull()
    }
  } finally {
    await chrome.close()
  }
})

for (const pair of screenPairs) {
  test(`${pair.folder} extension options reopen in a new tab with the saved key masked`, async () => {
    await showOptions(pair)
  })

  for (const state of ["connected", "refused"] as const) {
    // Each state owns its Chrome profile, Desk store and worker teardown.
    const panel = test.extend<object, { showPanel: () => Promise<void> }>({
      showPanel: [async ({}, use) => installPanel(pair, state, use), { scope: "worker" }],
    })
    const name = state === "connected" ? "connected side panel and live mark overlay" : "side panel authentication error"
    panel(`${pair.folder} ${name}`, async ({ showPanel }) => {
      await showPanel()
    })
  }
}
