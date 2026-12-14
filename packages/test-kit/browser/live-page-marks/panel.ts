import { Buffer } from "node:buffer"
import type { BrowserContext, CDPSession, Page } from "@playwright/test"

interface TargetInfo {
  targetId: string
  type: string
  url: string
}

declare const chrome: {
  sidePanel: { open(options: { tabId: number }): Promise<void> }
}

export interface Panel {
  evaluate<T>(expression: string): Promise<T>
  screenshot(): Promise<Buffer>
  clickText(text: string): Promise<void>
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

  function call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = nextId++
      const timer = setTimeout(() => {
        session.off("Target.receivedMessageFromTarget", listener)
        reject(new Error(`no answer for ${method}`))
      }, 15000)
      function listener(event: { sessionId: string; message: string }) {
        if (event.sessionId !== sessionId) return
        const message = JSON.parse(event.message) as {
          id?: number
          result?: T
          error?: { message?: string }
        }
        if (message.id !== id) return
        clearTimeout(timer)
        session.off("Target.receivedMessageFromTarget", listener)
        if (message.error) reject(new Error(`${method}: ${JSON.stringify(message.error)}`))
        else resolve(message.result as T)
      }
      session.on("Target.receivedMessageFromTarget", listener)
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

  return {
    evaluate,
    async screenshot() {
      const shot = await call<{ data: string }>("Page.captureScreenshot", { format: "png" })
      return Buffer.from(shot.data, "base64")
    },
    async clickText(text: string) {
      const found = await point(`(() => {
        const target = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === ${JSON.stringify(text)})
        if (!target) return null
        const box = target.getBoundingClientRect()
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      })()`)
      await call("Input.dispatchMouseEvent", { type: "mousePressed", x: found.x, y: found.y, button: "left", clickCount: 1 })
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: found.x, y: found.y, button: "left", clickCount: 1 })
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
