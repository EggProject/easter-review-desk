import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium, expect, type BrowserContext, type Page } from "@playwright/test"
import { scene } from "../../../goldens/prototype-parity/html-extension/scenes.ts"
import { configureDesk } from "../../live-page-submit/harness.ts"
import { deskTest } from "../shared/service.ts"
import { servePrototype } from "./reference.ts"

const product = fileURLToPath(new URL("../../../../../docs/extension/product/", import.meta.url))

export interface BridgeChrome {
  readonly context: BrowserContext
  readonly extensionId: string
  // The extension serves only the Desk address saved on its options page.
  open(origin: string, url: string): Promise<Page>
}

async function launch(extension: string): Promise<BridgeChrome> {
  // Native scale 2 under the emulated 2: an emulated scale alone halves every out-of-process frame document.
  const context = await chromium.launchPersistentContext("", {
    headless: false, viewport: scene.viewport, deviceScaleFactor: 2, colorScheme: scene.colorScheme,
    locale: "hu-HU", timezoneId: "Europe/Budapest",
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging", "--force-device-scale-factor=2"],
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

export function bridgeTest() {
  return deskTest().extend<{ chrome: BridgeChrome; prototypeOrigin: string }, { extension: string }>({
    extension: [async ({}, use) => {
      const build = spawnSync("bun", ["run", "build"], { cwd: product, stdio: "inherit" })
      if (build.error) throw build.error
      expect(build.status, "extension build exit code").toBe(0)
      await use(join(product, ".output", "chrome-mv3"))
    }, { scope: "worker" }],
    chrome: async ({ extension }, use) => {
      const chrome = await launch(extension)
      try {
        await use(chrome)
      } finally {
        await chrome.context.close()
      }
    },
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
