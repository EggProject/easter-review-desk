import { spawn } from "node:child_process"
import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { setTimeout } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { WindowReply, windowError, type WindowOptions } from "./protocol.ts"

const owner = fileURLToPath(new URL("owner.ts", import.meta.url))
const decodeReply = Schema.decodeUnknownSync(Schema.fromJsonString(WindowReply))

async function startOwner(options: WindowOptions) {
  const child = spawn(process.execPath, [owner, JSON.stringify(options)], {
    detached: true,
    stdio: ["ignore", "pipe", "ignore"],
  })
  const lines = createInterface({ input: child.stdout })
  try {
    const line = await new Promise<string>((resolve, reject) => {
      lines.once("line", resolve)
      lines.once("close", () => { reject(new Error("Window owner did not report startup")) })
      child.once("error", reject)
    })
    return decodeReply(line)
  } finally {
    lines.close()
    child.stdout.destroy()
    child.unref()
  }
}

async function focusOwner(profile: string) {
  const unix = await readFile(join(profile, "desk-window.socket"), "utf8").catch(() => undefined)
  if (!unix || !/^\/tmp\/review-desk-window-[\w]+\/focus$/.test(unix)) return undefined
  const response = await fetch("http://localhost", {
    unix, method: "POST", signal: AbortSignal.timeout(2000),
  }).catch(() => undefined)
  if (response?.ok) return decodeReply(await response.text())
}

export async function openDeskWindow(options: WindowOptions) {
  try {
    await mkdir(options.profile, { mode: 0o700, recursive: true })
    if (await focusOwner(options.profile) === "focused") return "focused"
    const started = await startOwner(options)
    if (started === "opened" || typeof started === "object") return started
    const deadline = performance.now() + 30000
    while (performance.now() < deadline) {
      if (await focusOwner(options.profile) === "focused") return "focused"
      await setTimeout(50)
    }
  } catch (error) {
    return windowError(`Hiba: a Review Desk ablaka nem érhető el. ${error instanceof Error ? error.message : String(error)}`)
  }
  return windowError("Hiba: a Review Desk ablaka nem érhető el.")
}
