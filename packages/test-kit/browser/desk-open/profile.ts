import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium, expect, type Browser } from "@playwright/test"

export async function chromeWrapper(profile: string) {
  const executable = join(profile, "chrome")
  const chrome = chromium.executablePath().replaceAll("'", "'\\''")
  await writeFile(executable, `#!/bin/sh
exec '${chrome}' --remote-debugging-port=0 --no-sandbox --force-device-scale-factor=2 --window-size=1440,940 --disable-background-mode "$@"
`, { mode: 0o700 })
  return executable
}

async function browserFromProfile(profile: string) {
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
      const portPublished = await access(join(profile, "DevToolsActivePort")).then(() => true, () => false)
      if (await ownerPresent(profile) || portPublished) {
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
