import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import configuration from "@easter-review-desk/i18n/config.json" with { type: "json" }
import { translationCatalogues } from "@easter-review-desk/translation-catalogues/translation-catalogues"
import { expect, test } from "@playwright/test"
import { readFile, readdir } from "node:fs/promises"
import { basename, join } from "node:path"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { extension, suite } from "../live-page-marks/config.ts"
import { dockedWidth, waitForDock, workerFor } from "../live-page-marks/harness.ts"
import { openPanel } from "../live-page-submit/panel.ts"
import { joinDeskAndChrome, startProductionDesk } from "../live-page-submit/service.ts"
import { settings } from "../theme-screens/settings.ts"
import { modes } from "./check.ts"
import { extensionSettings } from "./config.ts"
import { inspectDock } from "./extension-chrome.ts"
import { openCart } from "./extension-marks.ts"
import { inspectPanel, unauthorizedPanel } from "./extension-panel.ts"
import {
  assertBrowser, changeLanguage, checkDisconnected, checkOptions, connectAccount, expectExtension, type Inspect,
  openOptions, prepareUser, replaceAccount,
} from "./extension-preferences.ts"

test("the translations chunk contains every bundled namespace in both languages", async () => {
  const folder = join(extension, "chunks")
  const chunks = (await readdir(folder)).filter(name => name.startsWith("translations-") && name.endsWith(".js"))
  expect(chunks).toHaveLength(1)
  const source = await readFile(join(folder, chunks[0] ?? ""), "utf8")
  const catalogues = translationCatalogues(configuration.namespaces)
  for (const language of Language.literals) {
    const { common, web, extension } = catalogues[language]
    for (const message of [common.server.invalidResponse, web.consent.title, extension.title.options]) {
      expect(source.includes(message), "Missing message in the translations chunk " + message).toBe(true)
    }
  }
})

test("the built content scripts contain no i18next runtime", async () => {
  const files = await readdir(extension, { recursive: true })
  for (const script of ["content.js", "live-content.js"]) {
    const matches = files.filter(path => basename(path) === script)
    expect(matches, script).toHaveLength(1)
    for (const path of matches) {
      const source = await readFile(join(extension, path), "utf8")
      expect(source.length).toBeGreaterThan(0)
      expect(source).not.toMatch(/i18next/i)
    }
  }
})

for (const browserLanguage of Language.literals) {
  const locale = extensionSettings.locales[browserLanguage]
  const suffix = browserLanguage === "hu" ? "" : "-chrome-en"
  const startExtensionSession = () => joinDeskAndChrome(
    startProductionDesk(),
    launchChromeWithExtension(extension, null, [
      settings.rasterFlag,
      `--window-size=${String(suite.width)},${String(suite.height)}`,
      `--force-device-scale-factor=${String(suite.scale)}`,
    ], "light", locale),
  )
  for (const mode of modes) {
    // Each case owns a fresh Desk and profile. Teardown can await even a late startup.
    test.describe(() => {
      let startup: ReturnType<typeof startExtensionSession>
      test.beforeAll(async () => {
        startup = startExtensionSession()
        await startup
      })
      test.afterAll(async () => {
        const { loaded, service } = await startup
        await withRelease(() => loaded.close(), () => service.stop())
      })
      test(`extension screens in ${mode} with Chrome in ${browserLanguage}`, async ({ page: desk, browser }) => {
        const initial = mode === "en" ? "en" : "hu"
        const { loaded, service } = await startup
        const { context, extensionId } = loaded
        const worker = await workerFor(context, extensionId)
        const key = await prepareUser(desk, service, initial)
        await checkDisconnected(loaded, worker, service.url, initial === "en" ? initial : undefined)
        const setup = await openOptions(loaded)
        await assertBrowser(setup, browserLanguage, locale.locale)
        const response = await connectAccount(setup, service.url, key, initial, initial)
        expect(await response.json()).toStrictEqual({ theme: null, mode: null, language: initial })
        await setup.close()

        const options = await openOptions(loaded)
        await assertBrowser(options, browserLanguage, locale.locale)
        const navigations: string[] = []
        options.on("framenavigated", frame => { navigations.push(frame.url()) })
        const { cart, hostLanguage, tabId } = await openCart(loaded)
        const width = await cart.evaluate(() => innerWidth)
        const opened = await openPanel(context, extensionId, tabId)
        const { panel } = opened
        await withRelease(async () => {
          await cart.bringToFront()
          await waitForDock(cart, width, await dockedWidth(panel))
          await panel.setMetrics(suite.panelWidth, suite.height, suite.scale)
          await cart.setViewportSize({ width: suite.width - suite.panelWidth, height: suite.height })
          await inspectDock(loaded, panel, service.url, async (submit, readPreferences) => {
            await expectExtension(options, panel, initial)
            const inspect: Inspect = async run => {
              if (mode === "live") await changeLanguage(desk, panel, options, "en", readPreferences)
              await run(mode === "hu" ? "hu" : "en")
              if (mode === "live") await changeLanguage(desk, panel, options, "hu", readPreferences)
            }
            await inspectPanel({ panel, cart, mode, suffix, inspect, submit, hostLanguage })
            await checkOptions(options, initial, mode, suffix, service.url, key, inspect)
            await unauthorizedPanel(loaded, cart, service.url, mode, suffix, inspect)
            if (mode === "en") {
              const second = await browser.newPage()
              await withRelease(() => replaceAccount(options, panel, second, service, readPreferences), () => second.close())
            }
            expect(navigations).toEqual([])
          })
        }, () => opened.close())
      })
    })
  }
}
