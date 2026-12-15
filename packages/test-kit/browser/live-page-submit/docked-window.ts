import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { chromium, type BrowserContext } from "@playwright/test"
import type { ChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { evidenceFolder } from "./evidence.ts"

export async function launchDockedWindow(
  folder: string, extension: string, width: number, height: number, dpr: number,
): Promise<ChromeWithExtension & { capture(filename: string): Promise<void> }> {
  const display = spawn("Xvfb", ["-displayfd", "1", "-nolisten", "tcp", "-screen", "0",
    `${String(width * dpr)}x${String(height * dpr)}x24`], { stdio: ["ignore", "pipe", "inherit"] })
  const exited = new Promise<void>((resolve) => {
    display.once("close", () => { resolve() })
  })
  const lines = createInterface({ input: display.stdout })
  let context: BrowserContext | undefined
  const close = async () => {
    try {
      await context?.close()
    } finally {
      display.kill()
      await exited
    }
  }
  try {
    const number = await Promise.race([
      once(lines, "line").then(([line]: unknown[]) => line),
      once(display, "error").then(([error]: unknown[]) => { throw error }),
      exited.then(() => { throw new Error("Xvfb exited before opening a display") }),
    ])
    if (typeof number !== "string" || !/^\d+$/.test(number)) throw new Error("Invalid Xvfb display number")
    const env = { ...process.env, DISPLAY: `:${number}` }
    context = await chromium.launchPersistentContext(join(folder, "chrome"), {
      env, headless: false, viewport: null, deviceScaleFactor: undefined,
      ignoreDefaultArgs: ["--disable-extensions"],
      args: ["--enable-unsafe-extension-debugging", "--window-position=0,0",
        `--window-size=${String(width)},${String(height)}`, `--force-device-scale-factor=${String(dpr)}`],
    })
    const session = await context.browser()?.newBrowserCDPSession()
    if (!session) throw new Error("The headed Chrome has no browser session")
    const { id } = await session.send("Extensions.loadUnpacked", { path: extension })
    await session.detach()
    return {
      context, extensionId: id, close,
      async capture(filename) {
        await mkdir(evidenceFolder, { recursive: true })
        execFileSync("bun", [
          fileURLToPath(new URL("capture-window.ts", import.meta.url)),
          String(width * dpr), String(height * dpr), fileURLToPath(new URL(filename, evidenceFolder)),
        ], { env, stdio: "inherit" })
      },
    }
  } catch (error) {
    await close()
    throw error
  } finally {
    lines.close()
  }
}
