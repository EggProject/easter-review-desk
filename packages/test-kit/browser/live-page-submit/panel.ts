import { Buffer } from "node:buffer"
import type { BrowserContext, CDPSession } from "@playwright/test"
import { isObject } from "effect/Predicate"
import { Option, Schema } from "effect"
import { rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import type { MediaSession } from "@easter-review-desk/browser-harness/browser/theme"
import { panelReady, waitForTarget } from "../live-page-marks/panel.ts"

interface PanelEvent {
  method: string
  params: { readonly requestId?: string; readonly response?: unknown; readonly errorText?: string }
}

const protocolMessage = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  id: Schema.optional(Schema.Number),
  method: Schema.optional(Schema.String),
  params: Schema.optional(Schema.Struct({
    requestId: Schema.optional(Schema.String),
    response: Schema.optional(Schema.Unknown),
    errorText: Schema.optional(Schema.String),
  })),
  result: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Struct({ message: Schema.String })),
})))
const responseMetadata = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String, status: Schema.Number }))
const targets = Schema.Struct({
  issueKey: Schema.optionalKey(Schema.String),
  sessionId: Schema.optionalKey(Schema.String),
})
const decodeTargets = Schema.decodeUnknownOption(Schema.fromJsonString(targets))
const empty = Schema.Struct({})
const results = {
  "Emulation.setEmulatedMedia": empty,
  "Emulation.setDeviceMetricsOverride": empty,
  "Input.dispatchKeyEvent": empty,
  "Input.dispatchMouseEvent": empty,
  "Network.enable": empty,
  "Network.getRequestPostData": Schema.Struct({ postData: Schema.String }),
  "Network.getResponseBody": Schema.Struct({ body: Schema.String, base64Encoded: Schema.Boolean }),
  "Page.captureScreenshot": Schema.Struct({ data: Schema.String }),
  "Runtime.evaluate": Schema.Struct({
    result: Schema.Struct({ value: Schema.optional(Schema.Unknown) }),
    exceptionDetails: Schema.optional(Schema.Struct({
      text: Schema.String,
      exception: Schema.optional(Schema.Struct({ description: Schema.optional(Schema.String) })),
    })),
  }),
}
type Result = { [Method in keyof typeof results]: typeof results[Method]["Type"] }
const decode: { [Method in keyof Result]: (value: unknown) => Result[Method] } = {
  "Emulation.setEmulatedMedia": Schema.decodeUnknownSync(results["Emulation.setEmulatedMedia"]),
  "Emulation.setDeviceMetricsOverride": Schema.decodeUnknownSync(results["Emulation.setDeviceMetricsOverride"]),
  "Input.dispatchKeyEvent": Schema.decodeUnknownSync(results["Input.dispatchKeyEvent"]),
  "Input.dispatchMouseEvent": Schema.decodeUnknownSync(results["Input.dispatchMouseEvent"]),
  "Network.enable": Schema.decodeUnknownSync(results["Network.enable"]),
  "Network.getRequestPostData": Schema.decodeUnknownSync(results["Network.getRequestPostData"]),
  "Network.getResponseBody": Schema.decodeUnknownSync(results["Network.getResponseBody"]),
  "Page.captureScreenshot": Schema.decodeUnknownSync(results["Page.captureScreenshot"]),
  "Runtime.evaluate": Schema.decodeUnknownSync(results["Runtime.evaluate"]),
}
const decodePoint = Schema.decodeUnknownSync(Schema.Struct({ x: Schema.Number, y: Schema.Number }))
const decodeSize = Schema.decodeUnknownSync(Schema.Struct({ width: Schema.Number, height: Schema.Number }))

declare const chrome: {
  sidePanel: { open(options: { tabId: number }): Promise<void> }
}

interface NetworkResponse {
  readonly url: string
  readonly status: number
  readonly body: string
  readTargets(): Promise<typeof targets.Type | undefined>
}

export interface Panel extends MediaSession {
  evaluate(expression: string): Promise<unknown>
  setMetrics(width: number, height: number, deviceScaleFactor: number): Promise<void>
  screenshot(): Promise<Buffer>
  pressTab(): Promise<void>
  movePoint(x: number, y: number): Promise<void>
  clickPoint(x: number, y: number): Promise<void>
  clickText(text: string): Promise<void>
  clickSelector(selector: string): Promise<void>
  typeInto(selector: string, text: string): Promise<void>
  enableNetwork(): Promise<void>
  waitForResponse(endsWith: string): Promise<NetworkResponse>
  size(): Promise<{ width: number; height: number }>
  detach(): Promise<void>
}

function browserSession(context: BrowserContext): Promise<CDPSession> {
  const browser = context.browser()
  if (browser === null) throw new Error("the headed Chrome has no browser session")
  return browser.newBrowserCDPSession()
}

export async function attachPanel(session: CDPSession, targetId: string): Promise<Panel> {
  const { sessionId } = await session.send("Target.attachToTarget", {
    targetId,
    flatten: false,
  })
  let nextId = 1
  const pending = new Map<number, {
    resolve(value: unknown): void
    reject(reason: Error): void
    method: string
  }>()
  const eventListeners = new Set<(event: PanelEvent) => void>()

  function onSessionMessage(event: { sessionId: string; message: string }) {
    if (event.sessionId !== sessionId) return
    const message = protocolMessage(event.message)
    if (message.id !== undefined) {
      const waiting = pending.get(message.id)
      if (!waiting) return
      pending.delete(message.id)
      if (message.error) waiting.reject(new Error(`${waiting.method}: ${JSON.stringify(message.error)}`))
      else waiting.resolve(message.result)
      return
    }
    if (typeof message.method === "string") {
      const payload = { method: message.method, params: message.params ?? {} }
      eventListeners.forEach((listener) => { listener(payload) })
    }
  }
  session.on("Target.receivedMessageFromTarget", onSessionMessage)

  async function call<Method extends keyof Result>(method: Method, params: Record<string, unknown> = {}): Promise<Result[Method]> {
    const result = await new Promise<unknown>((resolve, reject) => {
      const id = nextId++
      pending.set(id, {
        resolve,
        reject,
        method,
      })
      void session.send("Target.sendMessageToTarget", {
        sessionId,
        message: JSON.stringify({ id, method, params }),
      }).catch((error: unknown) => {
        pending.delete(id)
        reject(error instanceof Error ? error : new Error(String(error)))
      })
    })
    return decode[method](result)
  }

  async function evaluate(expression: string): Promise<unknown> {
    const result = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) {
      throw new Error(
        `panel evaluation failed: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`,
      )
    }
    return result.result.value
  }

  async function clickTarget(expression: string): Promise<void> {
    // A docked panel can render text before its viewport opens. Dispatch
    // only when the selector actually receives events at the click point.
    const found = decodePoint(await rendered({ evaluate }, () => evaluate(`(() => {
      const target = ${expression}
      if (!target) return null
      target.scrollIntoView({ block: "center", behavior: "instant" })
      const box = target.getBoundingClientRect()
      const x = box.left + box.width / 2
      const y = box.top + box.height / 2
      const hit = document.elementFromPoint(x, y)
      // A disabled submission button ignores pointer events. A negative
      // click still has to land in its own container at the button center.
      const disabled = target.matches(":disabled") && hit?.contains(target)
      return target.contains(hit) || disabled ? { x, y } : null
    })()`), value => value !== null))
    await clickPoint(found.x, found.y)
  }

  async function movePoint(x: number, y: number): Promise<void> {
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y })
  }

  async function clickPoint(x: number, y: number): Promise<void> {
    await movePoint(x, y)
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 })
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 })
  }

  return {
    evaluate,
    send: call,
    async setMetrics(width: number, height: number, deviceScaleFactor: number) {
      await call("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor,
        mobile: false,
      })
    },
    async screenshot() {
      const shot = await call("Page.captureScreenshot", { format: "png" })
      return Buffer.from(shot.data, "base64")
    },
    async pressTab() {
      const tab = { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }
      await call("Input.dispatchKeyEvent", { ...tab, type: "rawKeyDown" })
      await call("Input.dispatchKeyEvent", { ...tab, type: "keyUp" })
    },
    movePoint,
    clickPoint,
    clickText(text: string) {
      return clickTarget(`[...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === ${JSON.stringify(text)})`)
    },
    clickSelector(selector: string) {
      return clickTarget(`document.querySelector(${JSON.stringify(selector)})`)
    },
    async typeInto(selector: string, text: string) {
      await evaluate(`(() => {
        const target = document.querySelector(${JSON.stringify(selector)})
        if (!(target instanceof HTMLTextAreaElement)) throw new Error("textarea not found")
        target.scrollIntoView({ block: "center" })
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set
        if (!setter) throw new Error("textarea setter missing")
        setter.call(target, ${JSON.stringify(text)})
        target.dispatchEvent(new Event("input", { bubbles: true }))
      })()`)
    },
    async enableNetwork() {
      await call("Network.enable")
    },
    waitForResponse(endsWith: string): Promise<NetworkResponse> {
      return new Promise<NetworkResponse>((resolve, reject) => {
        const responses = new Map<string, { url: string; status: number }>()
        function finish(value: NetworkResponse) {
          eventListeners.delete(listener)
          resolve(value)
        }
        function fail(error: Error) {
          eventListeners.delete(listener)
          reject(error)
        }
        const listener = (event: PanelEvent) => {
          if (event.method === "Network.responseReceived") {
            const requestId = event.params.requestId
            if (typeof requestId === "string" && isObject(event.params.response)) {
              const response = responseMetadata(event.params.response)
              if (response.url.endsWith(endsWith)) responses.set(requestId, response)
            }
            return
          }
          if (event.method === "Network.loadingFailed") {
            if (typeof event.params.requestId === "string" && responses.has(event.params.requestId)) {
              fail(new Error(`request failed: ${String(event.params.errorText)}`))
            }
            return
          }
          if (event.method === "Network.loadingFinished") {
            const requestId = event.params.requestId
            if (typeof requestId !== "string") return
            const known = responses.get(requestId)
            if (known === undefined) return
            responses.delete(requestId)
            void call("Network.getResponseBody", { requestId })
              .then((result) => {
                finish({
                  url: known.url,
                  status: known.status,
                  async readTargets() {
                    const { postData } = await call("Network.getRequestPostData", { requestId })
                    return Option.getOrUndefined(decodeTargets(postData))
                  },
                  body: result.base64Encoded ? Buffer.from(result.body, "base64").toString("utf8") : result.body,
                })
              })
              .catch((error: unknown) => { fail(error instanceof Error ? error : new Error(String(error))) })
          }
        }
        eventListeners.add(listener)
      })
    },
    async size() {
      return decodeSize(await evaluate(
        "({ width: innerWidth, height: innerHeight })",
      ))
    },
    async detach() {
      eventListeners.clear()
      pending.forEach((waiting) => {
        waiting.reject(new Error("panel detached"))
      })
      pending.clear()
      session.off("Target.receivedMessageFromTarget", onSessionMessage)
      await session.send("Target.detachFromTarget", { sessionId })
    },
  }
}

export interface OpenedPanel {
  panel: Panel
  close(): Promise<void>
}

export async function openPanel(
  context: BrowserContext,
  extensionId: string,
  tabId: number,
): Promise<OpenedPanel> {
  const session = await browserSession(context)
  const opener = await context.newPage()
  try {
    await opener.goto(`chrome-extension://${extensionId}/options.html`)
    await opener.evaluate((id) => {
      const button = document.createElement("button")
      button.id = "open-review-desk-panel"
      button.textContent = "Open panel"
      button.addEventListener("click", () => {
        void chrome.sidePanel.open({ tabId: id })
      })
      document.body.append(button)
    }, tabId)
    await opener.click("#open-review-desk-panel")
    const target = await waitForTarget(session, `chrome-extension://${extensionId}/sidepanel.html`)
    const panel = await attachPanel(session, target.targetId)
    await panel.evaluate(panelReady)
    return {
      panel,
      async close() {
        await panel.detach().catch(() => undefined)
        await Promise.allSettled([opener.close(), session.detach()])
      },
    }
  } catch (error) {
    await Promise.allSettled([opener.close(), session.detach()])
    throw error
  }
}
