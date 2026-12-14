import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium } from "@playwright/test"
import type { BrowserContext } from "@playwright/test"

export interface ChromeWithExtension {
  readonly context: BrowserContext
  readonly extensionId: string
  close(): Promise<void>
}

export async function launchChromeWithExtension(extensionPath: string): Promise<ChromeWithExtension> {
  const profile = await mkdtemp(join(tmpdir(), "review-desk-chrome-"))
  let context: BrowserContext | undefined
  try {
    context = await chromium.launchPersistentContext(profile, {
      headless: false,
      args: ["--enable-unsafe-extension-debugging"],
      ignoreDefaultArgs: ["--disable-extensions"],
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    })
    const browser = context.browser()
    if (browser === null) {
      throw new Error("the headed chrome has no browser session")
    }
    const session = await browser.newBrowserCDPSession()
    const { id } = await session.send("Extensions.loadUnpacked", { path: extensionPath })
    const loaded = context
    return {
      context: loaded,
      extensionId: id,
      close: async () => {
        try {
          await loaded.close()
        } finally {
          await rm(profile, { recursive: true, force: true })
        }
      },
    }
  } catch (error) {
    try {
      await context?.close()
    } finally {
      await rm(profile, { recursive: true, force: true })
    }
    throw error
  }
}
