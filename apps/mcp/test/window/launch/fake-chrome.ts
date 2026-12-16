import { deepStrictEqual } from "node:assert"
import { createReadStream, writeSync } from "node:fs"
import { resolve } from "node:path"

const [, , extensionPath, address, bootstrap] = process.argv
if (!extensionPath || !address || !bootstrap) throw new Error("Missing fake Chrome inputs")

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
for await (const chunk of input) {
  buffer += String(chunk)
  let end = buffer.indexOf("\0")
  while (end !== -1) {
    const { result = {}, event, ...expected } = exchanges[index] ?? {}
    const actual: unknown = JSON.parse(buffer.slice(0, end))
    deepStrictEqual(actual, { id: ++index, ...expected })
    if (event) writeSync(4, `${JSON.stringify(event)}\0`)
    writeSync(4, `${JSON.stringify({ id: index, result })}\0`)
    if (index === exchanges.length) input.destroy()
    buffer = buffer.slice(end + 1)
    end = buffer.indexOf("\0")
  }
}
