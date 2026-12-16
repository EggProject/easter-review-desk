import { spawn } from "node:child_process"
import { EventEmitter, on, once } from "node:events"
import { unwatchFile, watchFile, type Stats } from "node:fs"
import { mkdir, readFile } from "node:fs/promises"
import { createConnection } from "node:net"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { contactName, WindowReply, windowError, type WindowOptions } from "./protocol.ts"

const owner = fileURLToPath(new URL("owner.ts", import.meta.url))
const decodeReply = Schema.decodeUnknownSync(Schema.fromJsonString(WindowReply))
type ExistingWindow = "focused" | "already-open"

async function startOrContactOwner(options: WindowOptions, existing: ExistingWindow) {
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
    const next = await Promise.race([readReply(), waitForOwner(options.profile, existing, abort.signal)])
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

async function contactOwner(profile: string, existing: ExistingWindow, signal = new AbortController().signal) {
  const unix = await readFile(join(profile, contactName), "utf8").catch(() => undefined)
  if (!unix || !/^\/tmp\/review-desk-window-[\w]+\/focus$/.test(unix)) return undefined
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(2000)])
  if (existing === "already-open") {
    // Older owners focus the app for every HTTP request.
    const socket = createConnection(unix)
    try {
      await once(socket, "connect", { signal: deadline })
      return existing
    } catch {
      return undefined
    } finally {
      socket.destroy()
    }
  }
  const response = await fetch("http://localhost", {
    unix, method: "POST", signal: deadline,
  }).catch(() => undefined)
  if (response?.ok) return decodeReply(await response.text())
}

async function waitForOwner(profile: string, existing: ExistingWindow, signal: AbortSignal) {
  const events = new EventEmitter()
  const changes = on(events, "change", { signal })
  const contact = join(profile, contactName)
  const changed = (current: Stats) => { events.emit("change", current.nlink > 0) }
  // The contact is published by an atomic rename, which the directory watcher can miss.
  watchFile(contact, { interval: 50 }, changed)
  try {
    if (await contactOwner(profile, existing, signal) === existing) return existing
    for await (const [present] of changes) {
      if (present === true && await contactOwner(profile, existing, signal) === existing) return existing
    }
    throw new Error("Window contact watcher stopped")
  } finally {
    unwatchFile(contact, changed)
    await changes.return?.()
  }
}

async function openWindow<Existing extends ExistingWindow>(options: WindowOptions, existing: Existing) {
  try {
    await mkdir(options.profile, { mode: 0o700, recursive: true })
    if (await contactOwner(options.profile, existing) === existing) return existing
    const reply = await startOrContactOwner(options, existing)
    if (reply === existing) return existing
    if (reply === "opened" || typeof reply === "object") return reply
  } catch (error) {
    return windowError(`Hiba: a Review Desk ablaka nem érhető el. ${error instanceof Error ? error.message : String(error)}`)
  }
  return windowError("Hiba: a Review Desk ablaka nem érhető el.")
}

export function openDeskWindow(options: WindowOptions) {
  return openWindow(options, "focused")
}

export function openDeskWindowIfAbsent(options: WindowOptions) {
  return openWindow(options, "already-open")
}
