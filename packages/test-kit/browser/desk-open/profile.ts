import { execFile } from "node:child_process"
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { inspect, promisify } from "node:util"
import { chromium, expect, type Browser } from "@playwright/test"

const probe = fileURLToPath(new URL("../../../../apps/mcp/test/tools/desk-open/probe-profile.ts", import.meta.url))
const run = promisify(execFile)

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

export async function ownerPresent(profile: string) {
  const { stdout } = await run("bun", [probe, profile])
  if (stdout === "free\n") return false
  if (stdout === "held\n") return true
  throw new Error("Unexpected profile probe result")
}

export async function withProfile(run: (profile: string, connect: () => Promise<Browser>) => Promise<void>) {
  const profile = await mkdtemp(join(tmpdir(), "desk-open-"))
  let browser: Browser | undefined
  const errors: unknown[] = []
  try {
    await run(profile, async () => {
      browser = await browserFromProfile(profile)
      return browser
    })
  } catch (error) {
    errors.push(error)
  }
  try {
    const portPublished = await access(join(profile, "DevToolsActivePort")).then(() => true, () => false)
    if (portPublished) {
      const remaining = browser?.isConnected() ? browser : await browserFromProfile(profile)
      const session = await remaining.newBrowserCDPSession()
      await session.send("Browser.close")
      await remaining.close()
    }
    await expect.poll(() => ownerPresent(profile)).toBe(false)
  } catch (error) {
    errors.push(error)
  }
  try {
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  } catch (error) {
    errors.push(error)
  }
  const [first, ...later] = errors
  if (errors.length === 1) throw first
  if (later.length > 0) {
    const detail = later.map((error) => error instanceof Error ? error.message : inspect(error)).join("\n")
    throw new AggregateError(errors, `Chrome profile cleanup failed: ${detail}`, { cause: first })
  }
}
