import type { Locator, Page } from "@playwright/test"

type FrameTrace = {
  layer?: ShadowRoot
  messages: unknown[]
  releases: string[]
  redraws: number
  sender?: string
}

declare global {
  interface Window {
    frameTrace?: FrameTrace
    deskTrace?: { side: string | undefined; data: unknown }[]
    fixtureCommit?: () => void
  }
}

export async function observeFrames(page: Page, holdStatus = false) {
  await page.addInitScript((hold) => {
    if (window === window.top) {
      const messages: NonNullable<Window["deskTrace"]> = []
      window.deskTrace = messages
      window.addEventListener("message", (event: MessageEvent<unknown>) => {
        const frame = Array.from(document.querySelectorAll("iframe"))
          .find((iframe) => iframe.contentWindow === event.source)
        messages.push({ side: frame?.closest<HTMLElement>("[data-html-pane]")?.dataset.htmlPane, data: event.data })
      })
      return
    }
    const trace: FrameTrace = { messages: [], releases: [], redraws: 0 }
    window.frameTrace = trace
    const attachShadow: unknown = Object.getOwnPropertyDescriptor(Element.prototype, "attachShadow")?.value
    Element.prototype.attachShadow = function (options) {
      if (typeof attachShadow !== "function") throw new Error("Missing browser shadow support")
      const root: unknown = Reflect.apply(attachShadow, this, [options])
      if (!(root instanceof ShadowRoot)) throw new Error("Missing shadow root")
      if (this.localName === "desk-marks-layer") {
        trace.layer = root
        new MutationObserver(() => { trace.redraws += 1 }).observe(root, { childList: true })
      }
      return root
    }
    for (const kind of ["pointerup", "pointercancel", "lostpointercapture"]) {
      window.addEventListener(kind, (event) => {
        if (event.isTrusted) trace.releases.push(kind)
      }, { capture: true })
    }
    const animation = window.requestAnimationFrame.bind(window)
    const timer = window.setTimeout.bind(window)
    if (hold) {
      // The fixture holds the drawing engine's initial width report until the Desk answers.
      window.requestAnimationFrame = () => 0
      Object.defineProperty(window, "setTimeout", { value: (handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
        timeout === 250 ? 0 : timer(handler, timeout, ...args) })
    }
    window.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (event.source !== parent || !event.isTrusted) return
      trace.sender = event.origin
      trace.messages.push(structuredClone(event.data))
      if (hold && typeof event.data === "object" && event.data !== null &&
        "desk" in event.data && event.data.desk === "marks") {
        parent.postMessage({ desk: "fixture-marks-observed" }, event.origin)
        window.requestAnimationFrame = animation
        window.setTimeout = timer
      }
    }, { capture: true })
  }, holdStatus)
}

export async function markNumbers(document: Locator) {
  return document.evaluate((element) => {
    const layer = element.ownerDocument.defaultView?.frameTrace?.layer
    return Array.from(layer?.querySelectorAll("span") ?? [], (badge) => badge.textContent)
  })
}

export async function redrawCount(document: Locator) {
  return document.evaluate((element) => element.ownerDocument.defaultView?.frameTrace?.redraws ?? 0)
}

export async function deskReady(page: Page, side: "a" | "b") {
  return page.evaluate((side) =>
    window.deskTrace?.flatMap(({ side: source, data }) => {
      if (source !== side || typeof data !== "object" || data === null ||
        !("desk" in data) || data.desk !== "ready" || !("receipt" in data) ||
        !("token" in data) || typeof data.token !== "string") return []
      const { receipt } = data
      if (typeof receipt !== "string") return []
      const binding: unknown = JSON.parse(receipt)
      if (typeof binding !== "object" || binding === null || !("token" in binding) ||
        typeof binding.token !== "string") return []
      return [{ token: data.token, hasWidth: "width" in data, source, secret: binding.token }]
    }) ?? [], side)
}

export async function sendFrameMessage(
  page: Page, document: Locator, message: Record<string, unknown>, sequence: number,
) {
  await document.evaluate((element, payload) => {
    const frame = element.ownerDocument.defaultView
    const deskOrigin = frame?.frameTrace?.sender
    if (!frame || !deskOrigin) throw new Error("Missing frame response")
    frame.parent.postMessage(payload, deskOrigin)
  }, { ...message, sequence })
  await page.waitForFunction((sequence) => window.deskTrace?.some(({ data }) =>
    typeof data === "object" && data !== null && "sequence" in data && data.sequence === sequence), sequence)
}
