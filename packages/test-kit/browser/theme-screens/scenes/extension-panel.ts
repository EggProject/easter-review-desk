import { expect, type BrowserContext } from "@playwright/test"
import { fileURLToPath } from "node:url"
import { launchChromeWithExtension, type ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { contains, matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { emulateMode } from "@easter-review-desk/browser-harness/browser/theme"
import { fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { suite } from "../../live-page-marks/config.ts"
import { dockedWidth, tabIdFor, waitForDock, waitForLiveContent, workerFor } from "../../live-page-marks/harness.ts"
import { configureDesk, dragArea, expectEmptyDraft, markElement, typeNote } from "../../live-page-submit/harness.ts"
import { openPanel, type Panel } from "../../live-page-submit/panel.ts"
import { joinDeskAndChrome, startProductionDesk } from "../../live-page-submit/service.ts"
import { checkScreen, prepare, settings, type Pair } from "../config.ts"
import { extensionFor, selectExtensionTheme } from "../probes/extra-extension.ts"
import { capturePanel, checkPanelStyles } from "../probes/panel.ts"
import { checkLiveMarks } from "../probes/panel-marks.ts"
import { checkAlertBorder, checkExtensionModes } from "./extension-styles.ts"

async function createKey(context: BrowserContext, origin: string) {
  await authenticate(context, origin)
  const account = await context.newPage()
  return withRelease(async () => {
    await account.goto(origin)
    await account.getByRole("button", { name: "Fiók" }).click()
    await account.getByLabel("Kulcs neve").fill("Chrome")
    await account.getByRole("button", { name: "Kulcs létrehozása" }).click()
    const key = await account.getByLabel("Új API-kulcs").inputValue()
    expect(key).not.toBe("")
    return key
  }, () => account.close())
}

// A routed, stable origin keeps the active tab address visible without masking a random port.
async function openCart({ context, extensionId }: ChromeWithExtension, pair: Pair) {
  const worker = await workerFor(context, extensionId)
  await waitForLiveContent(worker)
  const page = await context.newPage()
  await prepare(page, pair)
  for (const asset of ["index.html", "style.css", "app.js"]) {
    const path = fileURLToPath(new URL(`../../live-page-marks/${asset}`, import.meta.url))
    await page.route(`${fixtureAddress}/${asset}`, route => route.fulfill({ path }))
  }
  await page.goto(`${fixtureAddress}/index.html`)
  await page.bringToFront()
  await expect(page.locator("#cart-count")).toHaveText("128")
  return { page, tabId: await tabIdFor(worker, fixtureAddress) }
}

async function checkPanel(panel: Panel, pair: Pair, screen: string) {
  // Sample the drawing action in its normal state, outside its translucent hover style.
  if (pair.theme === settings.probe.id) await panel.movePoint(0, 0)
  const image = await capturePanel(panel, settings.captureAttempts)
  if (pair.theme !== settings.probe.id) {
    expect(image).toMatchSnapshot([pair.folder, `${screen}.png`], { threshold: 0, maxDiffPixels: 0 })
  }
  await checkPanelStyles(panel, pair, screen)
}

type PanelState = "connected" | "refused"

export async function installPanel(
  pair: Pair,
  state: PanelState,
  use: (showPanel: () => Promise<void>) => Promise<void>,
) {
  const { loaded, service } = await joinDeskAndChrome(
    startProductionDesk(), launchChromeWithExtension(extensionFor(pair), null, [
      settings.rasterFlag,
      `--window-size=${String(suite.width)},${String(suite.height)}`,
      `--force-device-scale-factor=${String(suite.scale)}`,
    ], pair.mode),
  )
  await withRelease(async () => {
    const { context, extensionId } = loaded
    const key = state === "connected" ? await createKey(context, service.url) : ""
    await configureDesk(context, extensionId, service.url, key)
    // Pin the fixture after the address change has invalidated the previous account's cache.
    await selectExtensionTheme(loaded, pair)
    await use(() => showPanel(loaded, pair, state))
  }, () => Promise.all([loaded.close(), service.stop()]))
}

async function showPanel(loaded: ChromeWithExtension, pair: Pair, state: PanelState) {
  const { context, extensionId } = loaded
  const { page, tabId } = await openCart(loaded, pair)
  const fullWidth = await page.evaluate(() => innerWidth)
  const opened = await openPanel(context, extensionId, tabId)
  const { panel } = opened
  await withRelease(async () => {
    await page.bringToFront()
    await emulateMode(panel, pair.mode)
    // captureVisibleTab samples the native tab. Let Chrome dock before sizing either surface.
    await waitForDock(page, fullWidth, await dockedWidth(panel))
    await panel.setMetrics(suite.panelWidth, suite.height, suite.scale)
    await page.setViewportSize({ width: suite.width - suite.panelWidth, height: suite.height })
    expect(await rendered(panel, () => panel.evaluate('document.querySelector("[data-slot=panel-header] p")?.textContent'), matches(page.url()))).toBe(page.url())
    expect(await panel.evaluate("matchMedia('(prefers-color-scheme: dark)').matches")).toBe(pair.mode === "dark")
    if (state === "refused") {
      const error = () => panel.evaluate('document.querySelector(\'[data-choices-status="error"]\')?.innerText')
      expect(await rendered(panel, error, contains("HTTP 401"))).toContain("HTTP 401")
      await checkPanel(panel, pair, "oldalpanel-hiba")
      await checkAlertBorder(panel)
      return
    }
    await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
    await panel.clickSelector("#session-select")
    const sessions = () => panel.evaluate('document.querySelector(\'[data-slot="select-content"][data-open]\')?.innerText')
    expect(await rendered(panel, sessions, contains("s-w27"))).toContain("s-w27")
    await panel.clickSelector('[data-slot="select-content"][data-open] [role="option"]:first-child')
    const expanded = () => panel.evaluate('document.querySelector("#session-select")?.getAttribute("aria-expanded")')
    expect(await rendered(panel, expanded, matches("false"))).toBe("false")
    await panel.movePoint(0, 0)
    await checkPanel(panel, pair, "oldalpanel-ures")

    await panel.clickText("Jelölés rajzolása")
    await markElement(page, panel, "#cart-count", 1)
    await typeNote(panel, 0, "A számláló lelóg a fejlécről.")
    await dragArea(page, panel, "#apple", 2)
    await typeNote(panel, 1, "Az alma sorában hibás az ár.")
    await expect(page.locator("desk-marks-layer")).toHaveCSS("opacity", "1")
    await checkScreen(page, pair, "bovitmeny-jeloles-kep")
    await checkPanel(panel, pair, "bovitmeny-elo-oldal")
    await checkLiveMarks(page, panel)
    if (pair.mode === "light") await checkExtensionModes(panel)
  }, () => opened.close())
}
