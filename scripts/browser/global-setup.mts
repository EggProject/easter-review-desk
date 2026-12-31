import { spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { config } from "@easter-review-desk/browser-harness/config"

export default async function setup({ workers }: { workers: number }) {
  const server = await startService("scripts/browser/static-pages.ts")
  const displays: Array<() => Promise<void>> = []
  const close = async () => {
    await Promise.all([server.stop(), ...displays.map(stop => stop())])
  }
  try {
    if (typeof server.line !== "string") throw new Error("Invalid static server origin")
    process.env.REVIEW_DESK_ASSETS = server.line
    // Headed browsers sharing one X display can steal focus during a drag.
    // Xserver -displayfd allocates a free display and reports it when ready.
    await Promise.all(Array.from({ length: workers }, async (_, index) => {
      const display = spawn(config.display.executable, ["-displayfd", "1", "-nolisten", "tcp", "-screen", "0",
        config.display.geometry], { stdio: ["ignore", "pipe", "inherit"] })
      const exited = new Promise<void>(resolve => display.once("close", () => { resolve() }))
      displays.push(async () => {
        display.kill()
        await exited
      })
      const lines = createInterface({ input: display.stdout })
      const number = await Promise.race([
        once(lines, "line").then(([value]: unknown[]) => value),
        once(display, "error").then(([error]: unknown[]) => { throw error }),
        exited.then(() => { throw new Error("Xvfb closed before reporting its display") }),
      ])
      if (typeof number !== "string" || !/^\d+$/.test(number)) throw new Error(`Invalid X display: ${String(number)}`)
      process.env[`REVIEW_DESK_DISPLAY_${String(index)}`] = `:${number}`
    }))
    return close
  } catch (error) {
    await close()
    throw error
  }
}
