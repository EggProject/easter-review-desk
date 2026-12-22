import { modes, themeConfig } from "@easter-review-desk/theme/config"
import { expect, test, type Route } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { launchChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { withRelease } from "../../src/browser/rendered.ts"
import { fixtureAddress } from "../../src/config.ts"
import { extension } from "../live-page-marks/config.ts"
import { requirePlatform, screenLaunch, settings } from "./config.ts"
import { entryModule, evidence, proveBoot } from "./probes/boot.ts"
import { provePanel } from "./probes/boot-panel.ts"

const builds = {
  system: new URL("../../../../apps/web/dist/", import.meta.url),
  light: new URL("../../../../dist/browser/web-boot-light/", import.meta.url),
  dark: new URL("../../../../dist/browser/web-boot-dark/", import.meta.url),
}

test.describe.configure({ mode: "parallel" })
test.beforeAll(() => { requirePlatform() })
test.use({ launchOptions: screenLaunch })

for (const host of modes) {
  for (const initial of ["system", ...modes] as const) {
    test(`web boot with ${initial} on a ${host} system`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: host })
      const directory = fileURLToPath(builds[initial])
      const index = join(directory, "index.html")
      const main = entryModule(await readFile(index, "utf8"), fixtureAddress)
      const held = Promise.withResolvers<Route>()
      await page.route(fixtureAddress + "/**", route => {
        const url = route.request().url()
        if (url === main) {
          held.resolve(route)
          return
        }
        const { pathname } = new URL(url)
        return route.fulfill({ path: pathname === "/login" ? index : join(directory, pathname) })
      })
      await page.goto(fixtureAddress + "/login", { waitUntil: "commit" })
      const route = await held.promise
      const name = `web-${initial}-on-${host}`
      const session = await page.context().newCDPSession(page)
      await withRelease(() => proveBoot({
        evaluate: expression => page.evaluate(expression),
        screenshot: async () => Buffer.from((await session.send("Page.captureScreenshot")).data, "base64"),
      }, name, main, host, initial), () => route.fulfill({ path: join(directory, new URL(main).pathname) }))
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

  test(`extension boot without preferences on a ${host} system`, async () => {
    const args = host === "dark" ? [...screenLaunch.args, settings.darkModeFlag] : screenLaunch.args
    const chrome = await launchChromeWithExtension(extension, null, args, host)
    await withRelease(async () => {
      const page = await chrome.context.newPage()
      await page.goto(`chrome-extension://${chrome.extensionId}/options.html`)
      await expect(page.getByLabel("A Desk szerver címe")).toHaveValue("")
      await expect(page.locator("html")).toHaveAttribute("data-theme", themeConfig.default)
      await expect(page.locator("html")).toHaveAttribute("data-mode", "dark")
      expect(await page.evaluate(key => localStorage.getItem(key), themeConfig.storageKey)).toBeNull()
      await expect(page.getByRole("button")).toHaveText(["Mentés"])
      await expect(page.getByRole("combobox")).toHaveCount(0)
      await expect(page.getByRole("switch")).toHaveCount(0)
      const inputs = await page.locator("input").evaluateAll(fields => fields.map(field => field.getAttribute("type")))
      expect(inputs).toEqual(["url", "password"])
      await evidence("options-" + host, await page.screenshot())
      await provePanel(page, host)
    }, () => chrome.close())
  })
}
