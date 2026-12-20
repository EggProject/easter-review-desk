import { seedDesk } from "../../../fixtures/prototype-parity/html-extension/uploads.ts"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { prebuiltExtension } from "../../../../../scripts/browser/extension.ts"
import { config as shared } from "../../../src/config.ts"
import { parity, scale, scaleArgument } from "../config.ts"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium, expect, type BrowserContext, type Page } from "@playwright/test"
import { scene } from "../../../goldens/prototype-parity/html-extension/scenes.ts"
import { configureDesk } from "../../live-page-submit/harness.ts"
import { seededTest } from "../shared/service.ts"
import { servePrototype } from "./reference.ts"

const product = fileURLToPath(new URL("../../../../../apps/extension/", import.meta.url))

export interface BridgeChrome {
  readonly context: BrowserContext
  readonly extensionId: string
  // The extension serves only the Desk address saved on its options page.
  open(origin: string, url: string): Promise<Page>
}

async function launch(extension: string): Promise<BridgeChrome> {
  // Native scale 2 under the emulated 2: an emulated scale alone halves every out-of-process frame document.
  const context = await chromium.launchPersistentContext("", {
    headless: parity.headless, viewport: scene.viewport, deviceScaleFactor: scale, colorScheme: scene.colorScheme,
    locale: parity.locale, timezoneId: parity.timezoneId,
    ignoreDefaultArgs: [parity.chrome.ignore],
    args: [parity.chrome.debugging, scaleArgument],
  })
  try {
    const session = await context.browser()?.newBrowserCDPSession()
    if (!session) throw new Error("The headed Chrome has no browser session")
    const { id } = await session.send("Extensions.loadUnpacked", { path: extension })
    await session.detach()
    return {
      context, extensionId: id,
      async open(origin, url) {
        await configureDesk(context, id, origin)
        const page = await context.newPage()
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

async function useChrome({ extension }: { extension: string }, use: (chrome: BridgeChrome) => Promise<void>) {
  const chrome = await launch(extension)
  try {
    await use(chrome)
  } finally {
    await chrome.context.close()
  }
}

export function bridgeTest() {
  return seededTest(seedDesk, queue.clock).extend<{ chrome: BridgeChrome; referenceChrome: BridgeChrome; prototypeOrigin: string }, { extension: string }>({
    extension: [async ({}, use) => {
      const build = prebuiltExtension(product)
      expect(build.status, "extension build exit code").toBe(0)
      await use(join(product, shared.extensionBuild))
    }, { scope: "worker" }],
    chrome: useChrome,
    referenceChrome: useChrome,
    prototypeOrigin: async ({}, use) => {
      const server = await servePrototype()
      try {
        await use(server.url)
      } finally {
        await server.close()
      }
    },
  })
}

export const drawButton = (page: Page) => page.getByRole("button", { name: "Jelölés rajzolása", exact: true })

// The bridge answers within its 1500 ms hello window, and only a ready bridge enables drawing.
export async function bridgeReady(page: Page) {
  await expect(drawButton(page)).toBeEnabled()
}
