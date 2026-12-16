import { spawn } from "node:child_process"
import { on, once } from "node:events"
import { watch } from "node:fs"
import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { contactName, WindowReply, windowError, type WindowOptions } from "./protocol.ts"

const owner = fileURLToPath(new URL("owner.ts", import.meta.url))
const decodeReply = Schema.decodeUnknownSync(Schema.fromJsonString(WindowReply))

async function startOrFocusOwner(options: WindowOptions) {
  const child = spawn(process.execPath, [owner, JSON.stringify(options)], {
    detached: true,
    stdio: ["pipe", "pipe", "ignore"],
  })
  const closed = new Promise<void>((resolve) => { child.once("close", resolve) })
  const abort = new AbortController()
  let waiting = false
  let lines: ReturnType<typeof createInterface> | undefined
  try {
    await once(child, "spawn")
    lines = createInterface({ input: child.stdout })
    const replies = lines[Symbol.asyncIterator]()
    async function readReply() {
      const { done, value } = await replies.next()
      if (done) throw new Error("Window owner did not report startup")
      return decodeReply(value)
    }

    const first = await readReply()
    if (first !== "busy") return first
    waiting = true
    const next = await Promise.race([readReply(), waitForFocus(options.profile, abort.signal)])
    if (next !== "reserved") return next
    abort.abort()
    await new Promise<void>((resolve, reject) => {
      child.stdin.once("error", reject)
      child.stdin.end("start", resolve)
    })
    waiting = false
    return await readReply()
  } finally {
    abort.abort()
    if (waiting) child.kill("SIGKILL")
    lines?.close()
    child.stdout.destroy()
    child.stdin.destroy()
    child.unref()
    if (waiting) await closed
  }
}

async function focusOwner(profile: string, signal = new AbortController().signal) {
  const unix = await readFile(join(profile, contactName), "utf8").catch(() => undefined)
  if (!unix || !/^\/tmp\/review-desk-window-[\w]+\/focus$/.test(unix)) return undefined
  const response = await fetch("http://localhost", {
    unix, method: "POST", signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
  }).catch(() => undefined)
  if (response?.ok) return decodeReply(await response.text())
}

async function waitForFocus(profile: string, signal: AbortSignal) {
  const watcher = watch(profile)
  const changes = on(watcher, "change", { signal })
  try {
    if (await focusOwner(profile, signal) === "focused") return "focused"
    for await (const change of changes) {
      const filename: unknown = change[1]
      if ((filename === contactName || filename === null) && await focusOwner(profile, signal) === "focused") return "focused"
    }
    throw new Error("Window contact watcher stopped")
  } finally {
    watcher.close()
    await changes.return?.()
  }
}

export async function openDeskWindow(options: WindowOptions) {
  try {
    await mkdir(options.profile, { mode: 0o700, recursive: true })
    if (await focusOwner(options.profile) === "focused") return "focused"
    const reply = await startOrFocusOwner(options)
    if (reply === "opened" || reply === "focused" || typeof reply === "object") return reply
  } catch (error) {
    return windowError(`Hiba: a Review Desk ablaka nem érhető el. ${error instanceof Error ? error.message : String(error)}`)
  }
  return windowError("Hiba: a Review Desk ablaka nem érhető el.")
}
