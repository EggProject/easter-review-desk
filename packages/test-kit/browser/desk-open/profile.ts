import { access, mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium, expect, type Browser } from "@playwright/test"

export async function browserFromProfile(profile: string) {
  const [port] = (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")
  if (!port || !/^\d+$/.test(port)) throw new Error("Chrome did not publish its DevTools port")
  return chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 2000 })
}

export function ownerPresent(profile: string) {
  return access(join(profile, "desk-window.socket")).then(() => true, () => false)
}

export async function withProfile(run: (profile: string, connect: () => Promise<Browser>) => Promise<void>) {
  const profile = await mkdtemp(join(tmpdir(), "desk-open-"))
  let browser: Browser | undefined
  try {
    await run(profile, async () => {
      browser = await browserFromProfile(profile)
      return browser
    })
  } finally {
    try {
      if (await ownerPresent(profile)) {
        const remaining = browser?.isConnected() ? browser : await browserFromProfile(profile)
        const session = await remaining.newBrowserCDPSession()
        await session.send("Browser.close")
        await remaining.close()
        await expect.poll(() => ownerPresent(profile)).toBe(false)
      }
    } finally {
      await rm(profile, { recursive: true, force: true })
    }
  }
}
