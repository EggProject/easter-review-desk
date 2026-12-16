import { deepStrictEqual, ok } from "node:assert"
import { createReadStream, writeSync } from "node:fs"
import { resolve } from "node:path"

const [, , extensionPath, address, bootstrap, mode, lifetime] = process.argv
if (!extensionPath || !address || !bootstrap) throw new Error("Missing fake Chrome inputs")

const readiness = {
  method: "Runtime.evaluate",
  params: { awaitPromise: true, returnByValue: true },
  sessionId: "app",
  result: { result: { value: true } },
  event: undefined,
}
const exchanges = [
  { method: "Extensions.loadUnpacked", params: { path: resolve(extensionPath) }, result: { id: "desk-extension" } },
  { method: "Target.getTargets", params: {}, result: { targetInfos: [
    { type: "page", url: "about:blank", targetId: "other" },
    { type: "page", url: bootstrap, targetId: "page" },
  ] } },
  {
    method: "Target.setDiscoverTargets",
    params: { discover: true },
    event: { method: "Target.targetDestroyed", params: { targetId: "other" } },
  },
  { method: "Target.attachToTarget", params: { targetId: "page", flatten: true }, result: { sessionId: "app" } },
  { method: "Page.enable", params: {}, sessionId: "app" },
  { method: "Page.setLifecycleEventsEnabled", params: { enabled: true }, sessionId: "app" },
  {
    method: "Page.navigate",
    params: { url: "chrome-extension://desk-extension/options.html" },
    sessionId: "app",
    result: { loaderId: "options" },
    event: { method: "Page.lifecycleEvent", params: { name: "load", loaderId: "options" } },
  },
  { method: "Page.setLifecycleEventsEnabled", params: { enabled: false }, sessionId: "app" },
  {
    method: "Runtime.evaluate",
    params: { expression: `chrome.storage.local.set(${JSON.stringify({ deskServerUrl: address })})`, awaitPromise: true },
    sessionId: "app",
  },
  { method: "Page.navigate", params: { url: address }, sessionId: "app" },
  ...(mode === "owner" ? [readiness] : []),
  { method: "Target.detachFromTarget", params: { sessionId: "app" } },
  {
    method: "Target.activateTarget",
    params: { targetId: "page" },
    event: { method: "Target.targetDestroyed", params: { targetId: "page" } },
  },
]

let buffer = ""
let index = 0
const input = createReadStream("", { fd: 3, encoding: "utf8" })

async function holdWindow(url: string) {
  const response = await fetch(url, { method: "POST", body: address })
  if (await response.text() !== "destroy") process.exit(0)
  process.once("SIGTERM", () => {
    void fetch(new URL("/shutdown", url), { method: "POST" }).then(() => process.exit(0), () => process.exit(1))
  })
  writeSync(4, `${JSON.stringify({ method: "Target.targetDestroyed", params: { targetId: "page" } })}\0`)
}

for await (const chunk of input) {
  buffer += String(chunk)
  let end = buffer.indexOf("\0")
  while (end !== -1) {
    const exchange = exchanges[index]
    ok(exchange, "Unexpected fake Chrome request")
    const { result = {}, event, ...expected } = exchange
    let actual: unknown = JSON.parse(buffer.slice(0, end))
    if (exchange === readiness) {
      ok(typeof actual === "object" && actual !== null && "params" in actual)
      ok(typeof actual.params === "object" && actual.params !== null && "expression" in actual.params)
      const { expression, ...params } = actual.params
      ok(typeof expression === "string")
      actual = { ...actual, params }
    }
    deepStrictEqual(actual, { id: ++index, ...expected })
    const reply = `${JSON.stringify({ id: index, result })}\0`
    // The owner can terminate Chrome as soon as it receives the destruction event.
    writeSync(4, event ? `${JSON.stringify(event)}\0${reply}` : reply)
    // The owner needs a live process to distinguish target destruction from process exit.
    if (lifetime && exchange.method === "Target.detachFromTarget") {
      void holdWindow(lifetime).catch(() => process.exit(1))
    } else if (mode !== "owner" && index === exchanges.length) input.destroy()
    buffer = buffer.slice(end + 1)
    end = buffer.indexOf("\0")
  }
}
