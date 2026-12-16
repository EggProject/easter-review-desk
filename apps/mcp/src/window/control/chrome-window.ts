import { spawn, type ChildProcess } from "node:child_process"
import { Readable, Writable } from "node:stream"
import { Schema } from "effect"
import { launchChromeApp } from "../launch/chrome.ts"
import { debugPipe } from "../launch/debug-pipe.ts"
import type { WindowOptions } from "./protocol.ts"

const decodeTargets = Schema.decodeUnknownSync(Schema.Struct({
  targetInfos: Schema.Array(Schema.Struct({ type: Schema.String, targetId: Schema.String })),
}))
const decodeSession = Schema.decodeUnknownSync(Schema.Struct({ sessionId: Schema.String }))
const decodeDestroyed = Schema.is(Schema.Struct({
  method: Schema.Literal("Target.targetDestroyed"),
  params: Schema.Struct({ targetId: Schema.String }),
}))
const ready = Schema.is(Schema.Struct({ result: Schema.Struct({ value: Schema.Literal(true) }) }))

export async function openChromeWindow(options: WindowOptions) {
  let chrome: ChildProcess | undefined
  const app = await launchChromeApp(options, (binary, args, spawnOptions) => {
    chrome = spawn(binary, [...args, ...options.chromeArguments ?? []], spawnOptions)
    return chrome
  })
  if ("isError" in app) return app
  try {
    const writer = chrome?.stdio[3]
    const reader = chrome?.stdio[4]
    if (!(writer instanceof Writable) || !(reader instanceof Readable)) throw new Error("Missing Chrome debugging pipe")
    const destroyed = Promise.withResolvers<undefined>()
    const target: { id?: string } = {}
    // The launcher has finished its requests and detached from the page.
    const send = debugPipe(writer, reader, (event) => {
      if (decodeDestroyed(event) && event.params.targetId === target.id) destroyed.resolve(undefined)
    })
    await send("Target.setDiscoverTargets", { discover: true })
    const targets = decodeTargets(await send("Target.getTargets"))
    const targetId = targets.targetInfos.find(({ type }) => type === "page")?.targetId
    if (!targetId) throw new Error("Missing Review Desk window")
    target.id = targetId
    const { sessionId } = decodeSession(await send("Target.attachToTarget", { targetId, flatten: true }))
    // Desk renders its shell after subscribing to the event stream and receiving the snapshot.
    const rendered = await send("Runtime.evaluate", {
      expression: `new Promise(resolve => {
        const observer = new MutationObserver(check)
        const deadline = setTimeout(() => finish(false), 10000)
        function finish(value) { clearTimeout(deadline); observer.disconnect(); resolve(value) }
        function check() { if (document.querySelector("#root > *")) finish(true) }
        observer.observe(document, { childList: true, subtree: true })
        check()
      })`,
      awaitPromise: true,
      returnByValue: true,
    }, sessionId)
    if (!ready(rendered)) throw new Error("Review Desk did not receive its initial snapshot")
    await send("Target.detachFromTarget", { sessionId })
    const closed = Promise.race([app.closed, destroyed.promise]).then(() => app.close())
    return {
      closed,
      close: () => app.close(),
      focus: async () => { await send("Target.activateTarget", { targetId }) },
    }
  } catch (error) {
    await app.close()
    throw error
  }
}
