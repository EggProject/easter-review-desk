import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const entry = fileURLToPath(new URL("../../../../apps/mcp/test/window/launch/serve.ts", import.meta.url))
export const extension = fileURLToPath(new URL("../../../../docs/extension/product/.output/chrome-mv3/", import.meta.url))

export async function startApp(address: string, profile: string) {
  const child = spawn("bun", [entry, address, profile, extension, chromium.executablePath()], {
    stdio: ["ignore", "pipe", "inherit"],
  })
  const closed = new Promise<void>((done) => { child.once("close", done) })
  const lines = createInterface({ input: child.stdout })
  const line = new Promise<string>((done, reject) => {
    lines.once("line", done)
    lines.once("close", () => { reject(new Error("MCP launcher exited before reporting its DevTools endpoint")) })
    child.once("error", reject)
  })
  async function stop() {
    if (child.exitCode === null && child.signalCode === null) child.kill()
    await closed
  }
  try {
    const info: unknown = JSON.parse(await line)
    if (typeof info !== "object" || info === null || !("endpoint" in info) || typeof info.endpoint !== "string" ||
        !("extensionId" in info) || typeof info.extensionId !== "string") {
      throw new Error("MCP launcher reported an invalid DevTools endpoint")
    }
    const browser = await chromium.connectOverCDP(info.endpoint)
    const context = browser.contexts()[0]
    const page = context?.pages()[0]
    if (!context || !page) throw new Error("MCP launcher did not open an app page")
    return { browser, context, page, extensionId: info.extensionId, closed, stop }
  } catch (error) {
    await stop()
    throw error
  } finally {
    lines.close()
  }
}
