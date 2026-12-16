import { spawn, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import { resolve } from "node:path"
import { Readable, Writable } from "node:stream"
import type { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import { Schema } from "effect"
import { debugPipe } from "./debug-pipe.ts"

type StartChrome = (executable: string, args: string[], options: { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] }) => ChildProcess

interface ChromeLaunchOptions {
  readonly address: string
  readonly profile: string
  readonly extensionPath: string
  readonly executable?: string
}

interface AppWindow {
  readonly extensionId: string
  readonly targetId: string
  readonly sessionId: string
  readonly send: ReturnType<typeof debugPipe>
  readonly targetClosed: Promise<void>
  readonly closed: Promise<void>
  close(): Promise<void>
}

const bootstrap = new URL("blank.html", import.meta.url).href
const isTargetDestroyed = Schema.is(Schema.Struct({
  method: Schema.Literal("Target.targetDestroyed"),
  params: Schema.Struct({ targetId: Schema.String }),
}))

function isAppTarget(value: unknown): value is { targetId: string } {
  return typeof value === "object" && value !== null && "type" in value && value.type === "page" &&
    "url" in value && value.url === bootstrap && "targetId" in value && typeof value.targetId === "string"
}

function missingChrome(cause: unknown): ToolError | undefined {
  if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") {
    return { isError: true, content: [{ type: "text", text: "Hiba: a Review Desk felülete Chrome-ot kíván" }] }
  }
}

export async function launchChromeApp(options: ChromeLaunchOptions, start: StartChrome = spawn): Promise<AppWindow | ToolError> {
  const { address, profile, extensionPath } = options
  if (!URL.canParse(address) || !["http:", "https:"].includes(new URL(address).protocol)) {
    throw new Error("The Desk address must be an HTTP or HTTPS URL")
  }
  const executable = options.executable ?? process.env.CHROME_PATH ??
    (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome")
  const chrome = start(executable, [
    `--user-data-dir=${resolve(profile)}`,
    "--remote-debugging-pipe",
    "--enable-unsafe-extension-debugging",
    "--no-first-run",
    "--no-default-browser-check",
    // The Desk content script must see the stored address on its first document.
    `--app=${bootstrap}`,
  ], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] })
  const closed = new Promise<void>((done) => { chrome.once("close", done) })
  async function close() {
    if (chrome.pid !== undefined && chrome.exitCode === null && chrome.signalCode === null) chrome.kill()
    await closed
  }

  async function prepare() {
    const writer = chrome.stdio[3]
    const reader = chrome.stdio[4]
    if (!(writer instanceof Writable) || !(reader instanceof Readable)) throw new Error("Chrome debugging pipe is unavailable")
    const destroyed = Promise.withResolvers<undefined>()
    const target: { id?: string } = {}
    const documents = new Map<string, { promise: Promise<undefined>; resolve(value: undefined): void }>()
    function documentLoad(loaderId: string) {
      const observed = documents.get(loaderId) ?? Promise.withResolvers<undefined>()
      documents.set(loaderId, observed)
      return observed
    }
    const send = debugPipe(writer, reader, (event) => {
      if (isTargetDestroyed(event) && event.params.targetId === target.id) destroyed.resolve(undefined)
      if (typeof event !== "object" || event === null || !("method" in event) ||
          !("params" in event) || typeof event.params !== "object" || event.params === null) return
      const { method, params } = event
      if (method === "Page.lifecycleEvent" && "name" in params && params.name === "load" &&
          "loaderId" in params && typeof params.loaderId === "string") {
        documentLoad(params.loaderId).resolve(undefined)
      }
    })
    const loaded = await send("Extensions.loadUnpacked", { path: resolve(extensionPath) })
    if (typeof loaded !== "object" || loaded === null || !("id" in loaded) || typeof loaded.id !== "string") {
      throw new Error("Chrome did not return an extension ID")
    }
    const extensionId = loaded.id
    const listed = await send("Target.getTargets")
    const page = typeof listed === "object" && listed !== null && "targetInfos" in listed && Array.isArray(listed.targetInfos)
      ? listed.targetInfos.find(isAppTarget)
      : undefined
    if (!page) throw new Error(`Chrome did not open the blank app page: ${JSON.stringify(listed)}`)
    const { targetId } = page
    target.id = targetId
    await send("Target.setDiscoverTargets", { discover: true })
    const attached = await send("Target.attachToTarget", { targetId, flatten: true })
    if (typeof attached !== "object" || attached === null || !("sessionId" in attached) || typeof attached.sessionId !== "string") {
      throw new Error("Chrome did not attach to the app page")
    }
    const pageSession = attached.sessionId
    await send("Page.enable", {}, pageSession)
    await send("Page.setLifecycleEventsEnabled", { enabled: true }, pageSession)
    const options = await send("Page.navigate", { url: `chrome-extension://${extensionId}/options.html` }, pageSession)
    if (typeof options !== "object" || options === null || "errorText" in options ||
        !("loaderId" in options) || typeof options.loaderId !== "string") {
      throw new Error(`Chrome could not open the extension options: ${JSON.stringify(options)}`)
    }
    await documentLoad(options.loaderId).promise
    await send("Page.setLifecycleEventsEnabled", { enabled: false }, pageSession)
    const stored = await send("Runtime.evaluate", {
      expression: `chrome.storage.local.set(${JSON.stringify({ deskServerUrl: address })})`,
      awaitPromise: true,
    }, pageSession)
    if (typeof stored !== "object" || stored === null || "exceptionDetails" in stored) {
      throw new Error(`Chrome could not initialize the Desk extension: ${JSON.stringify(stored)}`)
    }
    const navigation = await send("Page.navigate", { url: address }, pageSession)
    if (typeof navigation !== "object" || navigation === null || "errorText" in navigation) {
      throw new Error(`Chrome could not navigate to the Desk: ${JSON.stringify(navigation)}`)
    }
    return { extensionId, targetId, sessionId: pageSession, send, targetClosed: destroyed.promise, closed, close }
  }

  let deadline: ReturnType<typeof setTimeout> | undefined
  const startupTimeout = new Promise<never>((_, reject) => {
    deadline = setTimeout(() => { reject(new Error("Timed out opening the Chrome app window")) }, 15000)
  })
  try {
    await once(chrome, "spawn")
    return await Promise.race([prepare(), startupTimeout, closed.then(() => {
      throw new Error("Chrome closed before the Desk opened")
    })])
  } catch (cause) {
    await close()
    const reply = missingChrome(cause)
    if (reply) return reply
    throw cause
  } finally {
    clearTimeout(deadline)
  }
}
