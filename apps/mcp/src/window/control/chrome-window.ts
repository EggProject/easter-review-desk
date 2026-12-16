import { Schema } from "effect"
import { launchChromeApp } from "../launch/chrome.ts"
import type { WindowOptions } from "./protocol.ts"

const ready = Schema.is(Schema.Struct({ result: Schema.Struct({ value: Schema.Literal(true) }) }))

export async function openChromeWindow(
  options: WindowOptions,
  start?: Parameters<typeof launchChromeApp>[1],
  beforeClose?: () => Promise<void> | undefined,
) {
  const app = await launchChromeApp(options, start)
  if ("isError" in app) return app
  const { send, targetId, sessionId } = app
  try {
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
    const closing = Promise.race([app.closed, app.targetClosed])
    const shutdown = async () => {
      try {
        await beforeClose?.()
      } finally {
        await app.close()
      }
    }
    let stopping: Promise<void> | undefined
    const close = () => stopping ??= shutdown()
    return {
      closing,
      closed: closing.then(close),
      close,
      focus: async () => { await send("Target.activateTarget", { targetId }) },
    }
  } catch (error) {
    await app.close()
    throw error
  }
}
