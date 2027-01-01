import { checkControlExtensionBoot, checkControlWebBoot } from "./control-startup.ts"
import { modes, themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, test } from "@playwright/test"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { extension } from "../live-page-marks/config.ts"
import { requirePlatform, screenLaunch, settings } from "./config.ts"
import { beforeMain, evidence, proveBoot } from "./probes/boot.ts"
import { provePanel } from "./probes/boot-panel.ts"

test.describe.configure({ mode: "parallel" })
test.beforeAll(() => { requirePlatform() })
test.use({ launchOptions: screenLaunch })

for (const [cache, stored] of [["empty cache", null], ["retired theme", "klasszikus"], ["unknown theme", "unknown"]] as const) {
  test.describe(cache, () => {
    for (const host of modes) {
      for (const initial of ["system", ...modes] as const) {
        test(`web boot with ${initial} on a ${host} system`, async ({ page }) => {
          await page.emulateMedia({ colorScheme: host, reducedMotion: "reduce" })
          if (stored) {
            await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value) }, { key: themeConfig.storageKey, value: stored })
          }
          const name = `web-${initial}-on-${host}`
          await beforeMain(page, initial, async main => {
            const session = await page.context().newCDPSession(page)
            await withRelease(() => proveBoot({
              evaluate: expression => page.evaluate(expression),
              screenshot: async () => Buffer.from((await session.send("Page.captureScreenshot")).data, "base64"),
            }, name, main, host, initial, page.locator("#splash"), stored), () => session.detach())
          })
          await expect(page.locator("#splash")).toHaveCount(0)
          await expect(page.getByLabel("E-mail-cím")).toBeVisible()
          const mode = initial === "system" ? host : initial
          await expect(page.locator("html")).toHaveAttribute("data-theme", themeConfig.default)
          await expect(page.locator("html")).toHaveAttribute("data-mode", mode)
          await evidence(name, await page.screenshot())
          const changed = host === "dark" ? "light" : "dark"
          await page.emulateMedia({ colorScheme: changed })
          await expect(page.locator("html")).toHaveAttribute("data-mode", initial === "system" ? changed : initial)
        })
      }

      test(`extension boot without a saved mode on a ${host} system`, async () => {
        const args = host === "dark" ? [...screenLaunch.args, settings.darkModeFlag] : screenLaunch.args
        const chrome = await launchChromeWithExtension(extension, null, args, host)
        await withRelease(async () => {
          const page = await chrome.context.newPage()
          if (stored) {
            await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value) }, { key: themeConfig.storageKey, value: stored })
          }
          await page.goto(`chrome-extension://${chrome.extensionId}/options.html`)
          await expect(page.getByLabel("A Desk szerver címe")).toHaveValue("")
          await expect(page.locator("html")).toHaveAttribute("data-theme", themeConfig.default)
          await expect(page.locator("html")).toHaveAttribute("data-mode", stored === "klasszikus" ? host : "dark")
          expect(await page.locator("html").getAttribute("data-system-mode")).toBe(stored === "klasszikus" ? "" : null)
          expect(await page.evaluate(key => localStorage.getItem(key), themeConfig.storageKey)).toBe(stored)
          await expect(page.locator("html")).toHaveAttribute("lang", "hu")
          await expect(page.getByRole("button")).toHaveText(["Mentés"])
          await expect(page.getByRole("combobox")).toHaveCount(0)
          await expect(page.getByRole("switch")).toHaveCount(0)
          const inputs = await page.locator("input").evaluateAll(fields => fields.map(field => field.getAttribute("type")))
          expect(inputs).toEqual(["url", "password"])
          await evidence("options-" + host, await page.screenshot())
          await provePanel(page, host, stored)
        }, () => chrome.close())
      })
    }
  })
}

for (const path of ["/", "/login", "/consent"] as const) {
  test("Effect UI uses the saved mode before web startup at " + path, async ({ page }) => {
    await checkControlWebBoot(page, path)
  })
}

test("Effect UI translates the first button after external MV3 boot", async () => {
  await checkControlExtensionBoot()
})
