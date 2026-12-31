import { suite } from "./config.ts"
import { config } from "@easter-review-desk/browser-harness/config"
import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdir } from "node:fs/promises"
import { basename, join } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { chromium, type BrowserContext } from "@playwright/test"
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { evidenceRoot } from "./evidence.ts"

export async function launchDockedWindow(
  folder: string, extension: string, width: number, height: number, dpr: number,
): Promise<ChromeWithExtension & { capture(filename: string | URL): Promise<void> }> {
  const display = spawn(suite.xvfb, [
    suite.displayArg, String(suite.displayFd), suite.noListenArg, suite.disableTransport,
    suite.screenArg, String(suite.screen),
    `${String(width * dpr)}x${String(height * dpr)}x${String(suite.depth)}`], { stdio: ["ignore", "pipe", "inherit"] })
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
    const env = { ...process.env, [suite.displayVariable]: `:${number}` }
    context = await chromium.launchPersistentContext(join(folder, suite.profile), {
      env, headless: suite.headless, viewport: suite.viewport, deviceScaleFactor: undefined,
      ignoreDefaultArgs: [suite.ignoreArg],
      args: [suite.debugArg, `${suite.positionArg}=${suite.position}`,
        `${suite.sizeArg}=${String(width)},${String(height)}`, `${suite.scaleArg}=${String(dpr)}`],
    })
    const session = await context.browser()?.newBrowserCDPSession()
    if (!session) throw new Error("The headed Chrome has no browser session")
    const { id } = await session.send("Extensions.loadUnpacked", { path: extension })
    await session.detach()
    return {
      context, extensionId: id, close,
      async capture(filename) {
        // Other suites supply a sibling path relative to this suite's evidence directory.
        const output = typeof filename === "string"
          ? new URL(filename, new URL(`${basename(import.meta.dirname)}/`, evidenceRoot))
          : filename
        await mkdir(new URL(".", output), { recursive: true })
        execFileSync(config.stdio.runner, [
          fileURLToPath(new URL("capture-window.ts", import.meta.url)),
          String(width * dpr), String(height * dpr), fileURLToPath(output),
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
