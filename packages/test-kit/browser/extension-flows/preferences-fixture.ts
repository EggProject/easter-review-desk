import { themeConfig, type Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, test as base, type Page } from "@playwright/test"
import { launchChromeWithExtension, type ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { modeControl, themeControl, waitForTheme } from "@easter-review-desk/browser-harness/browser/preferences"
import { matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { extension } from "../live-page-marks/config.ts"
import { startProductionDesk, type DeskService } from "../live-page-submit/service.ts"

export const test = base.extend<{
  service: DeskService
  loaded: ChromeWithExtension
  desk: Page
  options: Page
}>({
  service: async ({}, use) => {
    const service = await startProductionDesk()
    await withRelease(() => use(service), service.stop)
  },
  loaded: async ({}, use) => {
    const loaded = await launchChromeWithExtension(extension, undefined, [], "light")
    const errors: string[] = []
    loaded.context.on("weberror", error => { errors.push(error.error().message) })
    loaded.context.on("console", message => {
      if (message.type() === "error" && /uncaught|unhandled/i.test(message.text())) errors.push(message.text())
    })
    await withRelease(() => use(loaded), () => loaded.close())
    expect(errors).toEqual([])
  },
  desk: async ({ loaded }, use) => { await use(await loaded.context.newPage()) },
  options: async ({ loaded }, use) => {
    const options = await loaded.context.newPage()
    await options.goto(`chrome-extension://${loaded.extensionId}/options.html`)
    await expect(options.getByLabel("API-kulcs")).toBeVisible()
    await expect(options.locator("html")).toHaveAttribute("lang", "hu")
    await use(options)
  },
})

export function panelUrl({ extensionId }: ChromeWithExtension) {
  return `chrome-extension://${extensionId}/sidepanel.html`
}

export async function connect(options: Page, url: string, key: string) {
  await options.bringToFront()
  await options.getByLabel("A Desk szerver címe").fill(url)
  await options.getByLabel("API-kulcs").fill(key)
  await options.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(options.getByRole("status")).toHaveText("Elmentve")
}

export const cacheKeys = [themeConfig.storageKey, themeConfig.modeStorageKey]

export async function expectAppearance(page: Page, theme: string, mode: Mode, cache: readonly (string | null)[]) {
  await waitForTheme(page, theme, mode)
  // A connected account can have the same appearance as an empty extension.
  const stored = () => page.evaluate(keys => keys.map(key => localStorage.getItem(key)), cacheKeys)
  expect(await rendered(page, stored, matches(cache))).toEqual(cache)
  await expect(themeControl(page)).toHaveCount(0)
  await expect(modeControl(page)).toHaveCount(0)
}
