import { Buffer } from "node:buffer"
import type { BrowserContext, CDPSession, Page } from "@playwright/test"

interface TargetInfo {
  targetId: string
  type: string
  url: string
}

interface PanelEvent {
  method: string
  params: Record<string, unknown>
}

declare const chrome: {
  sidePanel: { open(options: { tabId: number }): Promise<void> }
}

export interface NetworkResponse {
  readonly url: string
  readonly status: number
  readonly body: string
}

export interface Panel {
  evaluate<T>(expression: string): Promise<T>
  setMetrics(width: number, height: number, deviceScaleFactor: number): Promise<void>
  screenshot(): Promise<Buffer>
  clickPoint(x: number, y: number): Promise<void>
  clickText(text: string): Promise<void>
  clickSelector(selector: string): Promise<void>
  typeInto(selector: string, text: string): Promise<void>
  enableNetwork(): Promise<void>
  waitForResponse(endsWith: string): Promise<NetworkResponse>
  wheel(x: number, y: number, deltaY: number): Promise<void>
  size(): Promise<{ width: number; height: number }>
  detach(): Promise<void>
}

function browserSession(context: BrowserContext): Promise<CDPSession> {
  const browser = context.browser()
  if (browser === null) throw new Error("the headed Chrome has no browser session")
  return browser.newBrowserCDPSession()
}

export async function waitForTarget(
  session: CDPSession,
  url: string,
  timeout = 15000,
): Promise<TargetInfo> {
  const matches = (info: TargetInfo) => info.type === "page" && info.url === url
  const current = await session.send("Target.getTargets")
  const found = (current.targetInfos as TargetInfo[]).find(matches)
  if (found) return found
  await session.send("Target.setDiscoverTargets", { discover: true })
  return new Promise<TargetInfo>((resolve, reject) => {
    const timer = setTimeout(() => {
      session.off("Target.targetCreated", listener)
      reject(new Error(`no target for ${url}`))
    }, timeout)
    function listener(event: { targetInfo: TargetInfo }) {
      if (!matches(event.targetInfo)) return
      clearTimeout(timer)
      session.off("Target.targetCreated", listener)
      resolve(event.targetInfo)
    }
    session.on("Target.targetCreated", listener)
  })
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
    timer: ReturnType<typeof setTimeout>
  }>()
  const eventListeners = new Set<(event: PanelEvent) => void>()

  function onSessionMessage(event: { sessionId: string; message: string }) {
    if (event.sessionId !== sessionId) return
    const message = JSON.parse(event.message) as {
      id?: number
      method?: string
      params?: Record<string, unknown>
      result?: unknown
      error?: { message?: string }
    }
    if (message.id !== undefined) {
      const waiting = pending.get(message.id)
      if (!waiting) return
      pending.delete(message.id)
      clearTimeout(waiting.timer)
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

  function call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = nextId++
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`no answer for ${method}`))
      }, 15000)
      pending.set(id, {
        resolve: (value) => { resolve(value as T) },
        reject,
        method,
        timer,
      })
      void session.send("Target.sendMessageToTarget", {
        sessionId,
        message: JSON.stringify({ id, method, params }),
      })
    })
  }

  async function evaluate<T>(expression: string): Promise<T> {
    if (typeof expression !== "string") throw new Error("the panel evaluation must be an expression string")
    const result = await call<{
      result: { value?: T }
      exceptionDetails?: { text?: string; exception?: { description?: string } }
    }>("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) {
      throw new Error(
        `panel evaluation failed: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "unknown"}`,
      )
    }
    return result.result.value as T
  }

  async function point(expression: string): Promise<{ x: number; y: number }> {
    const found = await evaluate<{ x: number; y: number } | null>(expression)
    if (!found) throw new Error("element not found in the panel")
    return found
  }

  async function clickPoint(x: number, y: number): Promise<void> {
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y })
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 })
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 })
  }

  return {
    evaluate,
    async setMetrics(width: number, height: number, deviceScaleFactor: number) {
      await call("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor,
        mobile: false,
      })
    },
    async screenshot() {
      const shot = await call<{ data: string }>("Page.captureScreenshot", { format: "png" })
      return Buffer.from(shot.data, "base64")
    },
    clickPoint,
    async clickText(text: string) {
      const found = await point(`(() => {
        const target = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === ${JSON.stringify(text)})
        if (!target) return null
        target.scrollIntoView({ block: "center" })
        const box = target.getBoundingClientRect()
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      })()`)
      await clickPoint(found.x, found.y)
    },
    async clickSelector(selector: string) {
      const found = await point(`(() => {
        const target = document.querySelector(${JSON.stringify(selector)})
        if (!(target instanceof Element)) return null
        target.scrollIntoView({ block: "center" })
        const box = target.getBoundingClientRect()
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      })()`)
      await clickPoint(found.x, found.y)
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
        const timer = setTimeout(() => {
          eventListeners.delete(listener)
          reject(new Error(`no response for ${endsWith}`))
        }, 15000)
        function finish(value: NetworkResponse) {
          clearTimeout(timer)
          eventListeners.delete(listener)
          resolve(value)
        }
        function fail(error: Error) {
          clearTimeout(timer)
          eventListeners.delete(listener)
          reject(error)
        }
        const listener = (event: PanelEvent) => {
          if (event.method === "Network.responseReceived") {
            const response = event.params.response as { url?: string; status?: number } | undefined
            const requestId = event.params.requestId
            if (typeof requestId === "string" && response?.url?.endsWith(endsWith) === true) {
              responses.set(requestId, { url: response.url, status: response.status ?? 0 })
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
            void call<{ body: string; base64Encoded: boolean }>("Network.getResponseBody", { requestId })
              .then((result) => {
                finish({
                  url: known.url,
                  status: known.status,
                  body: result.base64Encoded ? Buffer.from(result.body, "base64").toString("utf8") : result.body,
                })
              })
              .catch((error: unknown) => { fail(error instanceof Error ? error : new Error(String(error))) })
          }
        }
        eventListeners.add(listener)
      })
    },
    async wheel(x: number, y: number, deltaY: number) {
      await call("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY })
    },
    async size() {
      return evaluate<{ width: number; height: number }>(
        "({ width: innerWidth, height: innerHeight })",
      )
    },
    async detach() {
      eventListeners.clear()
      pending.forEach((waiting) => {
        clearTimeout(waiting.timer)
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
  opener: Page
  close(): Promise<void>
}

export async function openPanel(
  context: BrowserContext,
  extensionId: string,
  tabId: number,
): Promise<OpenedPanel> {
  const session = await browserSession(context)
  const opener = await context.newPage()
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
  return {
    panel,
    opener,
    async close() {
      // The panel target can already be gone when its browser closes.
      try {
        await panel.detach()
      } catch {
        return
      }
      await opener.close().catch(() => undefined)
    },
  }
}
