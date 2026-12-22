import { Schema } from "effect"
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
  evaluate(expression: string): Promise<unknown>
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
  type: "page" | "webview" = "page",
): Promise<TargetInfo> {
  return new Promise<TargetInfo>((resolve, reject) => {
    function cleanup() {
      session.off("Target.targetCreated", listener)
      session.off("Target.targetInfoChanged", listener)
    }
    function listener({ targetInfo }: { targetInfo: TargetInfo }) {
      if (targetInfo.type !== type || targetInfo.url !== url) return
      cleanup()
      resolve(targetInfo)
    }
    // Discovery announces existing targets too. A new page may still have a blank URL.
    session.on("Target.targetCreated", listener)
    session.on("Target.targetInfoChanged", listener)
    void session.send("Target.setDiscoverTargets", { discover: true }).catch((error: unknown) => {
      cleanup()
      reject(error instanceof Error ? error : new Error(String(error)))
    })
  })
}

// CDP can announce the target before Chrome has parsed the panel body.
export const panelReady = `document.readyState === "loading"
  ? new Promise(resolve => document.addEventListener("DOMContentLoaded", () => resolve(true), { once: true }))
  : true`

const decodeMessage = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  id: Schema.optional(Schema.Number),
  result: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Struct({ message: Schema.String })),
})))
const decodeEvaluation = Schema.decodeUnknownSync(Schema.Struct({
  result: Schema.Struct({ value: Schema.optional(Schema.Unknown) }),
  exceptionDetails: Schema.optional(Schema.Struct({
    text: Schema.String,
    exception: Schema.optional(Schema.Struct({ description: Schema.optional(Schema.String) })),
  })),
}))
const decodeShot = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.String }))
const decodePoint = Schema.decodeUnknownSync(Schema.Struct({ x: Schema.Number, y: Schema.Number }))
const decodeSize = Schema.decodeUnknownSync(Schema.Struct({ width: Schema.Number, height: Schema.Number }))

export async function attachPanel(session: CDPSession, targetId: string): Promise<Panel> {
  const { sessionId } = await session.send("Target.attachToTarget", {
    targetId,
    flatten: false,
  })
  let nextId = 1

  function call(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    return new Promise<unknown>((resolve, reject) => {
      const id = nextId++
      function listener(event: { sessionId: string; message: string }) {
        if (event.sessionId !== sessionId) return
        try {
          const message = decodeMessage(event.message)
          if (message.id !== id) return
          if (message.error) reject(new Error(`${method}: ${message.error.message}`))
          else resolve(message.result)
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)))
        }
        session.off("Target.receivedMessageFromTarget", listener)
      }
      session.on("Target.receivedMessageFromTarget", listener)
      void session.send("Target.sendMessageToTarget", {
        sessionId,
        message: JSON.stringify({ id, method, params }),
      }).catch((error: unknown) => {
        session.off("Target.receivedMessageFromTarget", listener)
        reject(error instanceof Error ? error : new Error(String(error)))
      })
    })
  }

  async function evaluate(expression: string): Promise<unknown> {
    if (typeof expression !== "string") throw new Error("the panel evaluation must be an expression string")
    const result = decodeEvaluation(await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }))
    if (result.exceptionDetails) {
      throw new Error(
        `panel evaluation failed: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`,
      )
    }
    return result.result.value
  }

  async function point(expression: string): Promise<{ x: number; y: number }> {
    const found = await evaluate(expression)
    if (!found) throw new Error("element not found in the panel")
    return decodePoint(found)
  }

  return {
    evaluate,
    async screenshot() {
      const shot = decodeShot(await call("Page.captureScreenshot", { format: "png" }))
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
      return decodeSize(await evaluate("({ width: innerWidth, height: innerHeight })"))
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
  await panel.evaluate(panelReady)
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
