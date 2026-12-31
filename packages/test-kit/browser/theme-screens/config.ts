import { modes, type Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import { emulateMode, selectTheme } from "@easter-review-desk/browser-harness/browser/theme"
import { checkColors } from "./probes/colors.ts"
import { checkContrast } from "./probes/contrast.ts"
import { inspectProbe, prepareProbe } from "./probes/extra.ts"
import { checkMarkScreen } from "./probes/marks.ts"
import { settings } from "./settings.ts"

export { settings, decodeScreens } from "./settings.ts"

// Repaint complete tiles so that rounded borders do not depend on previous damage regions.
export const screenLaunch = { args: [settings.rasterFlag] }

export interface Pair {
  readonly theme: string
  readonly mode: Mode
  readonly folder: string
}

export const pairs: readonly Pair[] = settings.themes.flatMap((theme) =>
  modes.map((mode) => ({ theme, mode, folder: `${theme}-${mode}` })))

export const screenPairs: readonly Pair[] = [...pairs, ...modes.map(mode => ({
  theme: settings.probe.id, mode, folder: settings.probe.id + "-" + mode,
}))]

export function requirePlatform(platform = process.platform + "-" + process.arch) {
  if (platform !== settings.platform) throw new Error(`Expected ${settings.platform}, got ${platform}`)
}

export async function prepare(page: Page, pair: Pair) {
  if (pair.theme === settings.probe.id) await prepareProbe(page, pair.mode)
  else await selectTheme(page, pair.theme)
  await emulateMode(page, pair.mode)
}

export async function checkScreen(page: Page, pair: Pair, name: string) {
  requirePlatform()
  // The Desk can render beneath the splash before its first interactive frame.
  await expect(page.locator("#splash")).toHaveCount(0)
  if (pair.theme !== settings.probe.id) await compareScreen(page, pair, name)
  if (name === "bovitmeny-jeloles-kep") return
  await expect(page.locator("html")).toHaveAttribute("data-theme", pair.theme)
  await expect(page.locator("html")).toHaveAttribute("data-mode", pair.mode)
  if (pair.theme === settings.probe.id) expect(await page.evaluate(inspectProbe)).toBe(true)
  await checkColors(page)
  await checkMarkScreen(page, name)
  if (pair.theme === "eggproject") await checkContrast(page)
}

async function compareScreen(page: Page, pair: Pair, name: string) {
  const selectors = name === "hozzajarulas" ? settings.masks.hozzajarulas : []
  const mask = selectors.map((selector) => page.locator(selector))
  for (const locator of mask) {
    await expect(locator).toBeVisible()
    // A random first glyph can overhang the left edge of Playwright's mask by a pixel.
    await locator.evaluate(element => { element.style.overflow = "clip" })
  }
  await expect(page).toHaveScreenshot([pair.folder, `${name}.png`], { mask, maskColor: settings.maskColor })
}
