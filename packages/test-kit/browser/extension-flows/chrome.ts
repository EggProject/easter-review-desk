import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { catalogues } from "../app-routes/decision-language.ts"
import { seedDesk } from "@easter-review-desk/test-fixtures/extension-flows/uploads"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { flows, scale, scaleArgument } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { decodeIdentity, decodeManifest } from "./manifest.ts"
import { fileURLToPath } from "node:url"
import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test"
import type { Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { selectTheme, writeExtensionTheme } from "@easter-review-desk/browser-harness/browser/theme"
import { pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { scene } from "../../goldens/extension-flows/scenes.ts"
import { configureDesk } from "../live-page-submit/harness.ts"
import { seededTest, useDeskCopy } from "../review-flows/shared/service.ts"

const product = fileURLToPath(new URL("../../../../apps/extension/", import.meta.url))

type ConfigureBridge = (context: BrowserContext, extensionId: string, origin: string) => Promise<void>

export interface BridgeChrome {
  readonly context: BrowserContext
  readonly extensionId: string
  // The extension serves only the Desk address saved on its options page.
  open(origin: string, url: string, configure?: ConfigureBridge): Promise<Page>
}

interface Appearance {
  readonly preparePage?: (page: Page) => Promise<void>
  readonly theme: string
  readonly mode: Mode
}

async function launch(extension: string, args: readonly string[], pair?: Appearance): Promise<BridgeChrome> {
  // Native scale 2 under the emulated 2: an emulated scale alone halves every out-of-process frame document.
  const context = await chromium.launchPersistentContext("", {
    headless: flows.headless, viewport: scene.viewport, deviceScaleFactor: scale, colorScheme: pair?.mode ?? scene.colorScheme,
    locale: flows.locale, timezoneId: flows.timezoneId,
    reducedMotion: shared.browser.reducedMotion,
    ignoreDefaultArgs: [flows.chrome.ignore],
    args: [flows.chrome.debugging, scaleArgument, ...args],
  })
  try {
    const session = await context.browser()?.newBrowserCDPSession()
    if (!session) throw new Error("The headed Chrome has no browser session")
    const { id } = await session.send("Extensions.loadUnpacked", { path: extension })
    await session.detach()
    if (pair) {
      await selectTheme(context, pair.theme)
      await writeExtensionTheme(context, id, pair.theme)
    } else await pinChrome({ context, extensionId: id })
    return {
      context, extensionId: id,
      async open(origin, url, configure = configureDesk) {
        await configure(context, id, origin)
        const page = await context.newPage()
        await pair?.preparePage?.(page)
        await page.clock.setFixedTime(new Date(scene.clock))
        await page.goto(url)
        await page.bringToFront()
        return page
      },
    }
  } catch (error) {
    await context.close()
    throw error
  }
}

export function bridgeTest(pair?: Appearance, args: readonly string[] = []) {
  async function useChrome({ extension }: { extension: string }, use: (chrome: BridgeChrome) => Promise<void>) {
    const chrome = await launch(extension, args, pair)
    try {
      await use(chrome)
    } finally {
      await chrome.context.close()
    }
  }

  return seededTest(seedDesk, queue.clock, pair ? test : undefined).extend<{ chrome: BridgeChrome; otherChrome: BridgeChrome; otherDeskUrl: string }, { extension: string }>({
    extension: [async ({}, use) => {
      const build = prebuiltExtension(product)
      expect(build.status, "extension build exit code").toBe(0)
      await use(join(product, shared.extensionBuild))
    }, { scope: "worker" }],
    chrome: useChrome,
    otherChrome: useChrome,
    otherDeskUrl: async ({ bundle, template }, use) => { await useDeskCopy(bundle, template.folder, queue.clock, use) },
  })
}

export const drawButton = (page: Page, language: Language = "hu") =>
  page.getByRole("button", { name: catalogues[language].editors.mark.draw, exact: true })

// The bridge answers within its 1500 ms hello window, and only a ready bridge enables drawing.
export async function bridgeReady(page: Page, language: Language = "hu") {
  await expect(drawButton(page, language)).toBeEnabled()
}

export async function inspectExtension(folder: string, profile: string, expectedAddress?: string) {
  const built = decodeManifest(await readFile(join(folder, "manifest.json"), "utf8"))
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, locale: flows.locale,
    ignoreDefaultArgs: [flows.chrome.ignore], args: [flows.chrome.debugging],
  })
  return withRelease(async () => {
    const session = await context.browser()?.newBrowserCDPSession()
    if (!session) throw new Error("Missing Chrome browser session")
    const { id } = await withRelease(() => session.send("Extensions.loadUnpacked", { path: folder }), () => session.detach())
    const options = await context.newPage()
    await options.goto(`chrome-extension://${id}/options.html`)
    const identity = decodeIdentity(await options.evaluate(`(async () => ({
      id: chrome.runtime.id,
      redirect: chrome.identity.getRedirectURL(),
      manifest: chrome.runtime.getManifest(),
      granted: await chrome.permissions.getAll()
    }))()`))
    expect(identity.id).toBe(id)
    expect(identity.redirect).toBe(`https://${id}.chromiumapp.org/`)
    expect(identity.manifest).toEqual(built)
    if (expectedAddress === undefined) {
      await configureDesk(context, id, "https://desk.example")
    } else {
      await expect(options.getByLabel("A Desk szerver címe")).toHaveValue(expectedAddress)
    }
    return identity
  }, () => context.close())
}
