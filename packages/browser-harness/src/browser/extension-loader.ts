import { config } from "../config.ts"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { inspect } from "node:util"
import { chromium } from "@playwright/test"
import type { BrowserContext, BrowserContextOptions } from "@playwright/test"

export interface ChromeWithExtension {
  readonly context: BrowserContext
  readonly extensionId: string
  close(): Promise<void>
}

async function withCleanup<T>(run: () => T | Promise<T>, cleanup: () => Promise<void>): Promise<T> {
  let result: T
  try {
    result = await run()
  } catch (error) {
    try {
      await cleanup()
    } catch (cleanupError) {
      const detail = cleanupError instanceof Error ? cleanupError.message : inspect(cleanupError)
      throw new AggregateError([error, cleanupError], `Chrome profile cleanup failed: ${detail}`, { cause: error })
    }
    throw error
  }
  await cleanup()
  return result
}

function closeChromeProfile(profile: string, close: () => Promise<void> | undefined): Promise<void> {
  return withCleanup(close, () => rm(profile, { recursive: true, force: true, maxRetries: config.profileRetries }))
}

// Playwright copies the configured scale into every context missing this key.
// A native window must explicitly clear it when disabling viewport emulation.
const nativeWindow = Object.defineProperty({ viewport: null }, "deviceScaleFactor" satisfies keyof BrowserContextOptions, {
  enumerable: true, value: undefined,
})

export async function launchChromeWithExtension(
  extensionPath: string,
  deviceScaleFactor: number | null = config.browser.deviceScaleFactor,
  args: readonly string[] = [],
  colorScheme?: BrowserContextOptions["colorScheme"],
  language?: { readonly locale: string; readonly linux: string },
): Promise<ChromeWithExtension> {
  const profile = await mkdtemp(join(tmpdir(), "review-desk-chrome-"))
  let context: BrowserContext | undefined
  try {
    context = await chromium.launchPersistentContext(profile, {
      headless: false,
      reducedMotion: config.browser.reducedMotion,
      args: ["--enable-unsafe-extension-debugging", ...args,
        ...(!language || process.platform === "linux" ? [] : [`--lang=${language.locale}`]),
      ],
      ...(language && { locale: language.locale }),
      ...(language && process.platform === "linux" && {
        env: {
          ...process.env,
          LANGUAGE: language.locale.replace("-", "_"),
          LC_ALL: language.linux,
          LANG: language.linux,
        },
      }),
      ignoreDefaultArgs: ["--disable-extensions"],
      ...(colorScheme === undefined ? {} : { colorScheme }),
      ...(deviceScaleFactor === null ? nativeWindow : { viewport: config.browser.viewport, deviceScaleFactor }),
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
      close: () => closeChromeProfile(profile, () => loaded.close()),
    }
  } catch (error) {
    return withCleanup(() => { throw error }, () => closeChromeProfile(profile, () => context?.close()))
  }
}
