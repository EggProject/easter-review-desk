import { rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, type Locator, type Page } from "@playwright/test"

type FrameTrace = {
  layer?: ShadowRoot
  messages: unknown[]
  releases: string[]
  redraws: number
  sender?: string
  pageshows: boolean[]
}

declare global {
  interface Window {
    frameTrace?: FrameTrace
    deskTrace?: { side: string | undefined; data: unknown }[]
    deskPageshows?: boolean[]
    fixtureCommit?: () => void
    frameStatusRelease?: () => void
  }
}

export async function observeFrames(page: Page, holdStatus: boolean | "manual" = false) {
  await page.addInitScript((hold) => {
    if (window === window.top) {
      const messages: NonNullable<Window["deskTrace"]> = []
      window.deskTrace = messages
      const pageshows: boolean[] = []
      window.deskPageshows = pageshows
      window.addEventListener("pageshow", (event) => { pageshows.push(event.persisted) })
      // Queue redraws behind the original report until the sandbox has replayed them in order.
      const pending = new WeakMap<Window, { reports: { status: unknown; ordinal: number }[]; delivered: number; replaying: boolean; released: boolean }>()
      window.addEventListener("message", (event: MessageEvent<unknown>) => {
        const frame = Array.from(document.querySelectorAll("iframe"))
          .find((iframe) => iframe.contentWindow === event.source)
        const source = frame?.contentWindow
        const side = frame?.closest<HTMLElement>("[data-html-pane]")?.dataset.htmlPane
        const data = event.data
        if (hold && source && event.isTrusted && event.origin === "null" &&
          typeof data === "object" && data !== null && "desk" in data) {
          const state = pending.get(source) ?? { reports: [], delivered: 0, replaying: false, released: false }
          // Only queue spontaneous redraws. Numbered messages are explicit test inputs.
          if (data.desk === "status" && !("sequence" in data) && !state.replaying && (!state.released || state.reports.length)) {
            event.stopImmediatePropagation()
            const first = state.reports.length === 0
            const report = { status: data, ordinal: state.reports.length + state.delivered }
            state.reports.push(report)
            pending.set(source, state)
            messages.push({ side, data: { desk: first ? "fixture-held" : "fixture-queued", ...report } })
            if (first) source.postMessage({ desk: "fixture-held" }, "*")
            return
          }
          let send = false
          if (data.desk === "fixture-replaying") state.replaying = true
          if (data.desk === "fixture-delivered") {
            state.replaying = false
            state.reports.shift()
            state.delivered += 1
            send = state.reports.length > 0
          } else if (!state.released && state.reports.length &&
            data.desk === (hold === "manual" ? "fixture-release" : "fixture-marks-observed")) {
            state.released = true
            send = true
          }
          if (send) source.postMessage({ desk: "fixture-replay", ...state.reports[0] }, "*")
        }
        messages.push({ side, data })
      }, { capture: true })
      return
    }
    const trace: FrameTrace = { messages: [], releases: [], redraws: 0, pageshows: [] }
    window.addEventListener("pageshow", (event) => { trace.pageshows.push(event.persisted) })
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
    window.addEventListener("pointercancel", (event) => {
      if (event.isTrusted) trace.releases.push(event.type)
    }, { capture: true })
    if (hold === "manual") {
      window.frameStatusRelease = () => {
        if (!trace.sender) throw new Error("Missing frame response")
        parent.postMessage({ desk: "fixture-release" }, trace.sender)
      }
    }
    let held = false
    let marksObserved = false
    let acknowledged = false
    window.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (event.source !== parent || !event.isTrusted) return
      // Repost from the sandbox so Chrome supplies the original source and opaque origin.
      if (hold && typeof event.data === "object" && event.data !== null &&
        "desk" in event.data && event.data.desk === "fixture-replay" && "status" in event.data && "ordinal" in event.data) {
        parent.postMessage({ desk: "fixture-replaying", ordinal: event.data.ordinal }, event.origin)
        parent.postMessage(event.data.status, event.origin)
        parent.postMessage({ desk: "fixture-delivered", ordinal: event.data.ordinal }, event.origin)
        return
      }
      const kind = typeof event.data === "object" && event.data !== null && "desk" in event.data ? event.data.desk : undefined
      if (hold && kind === "fixture-held") held = true
      else {
        trace.sender = event.origin
        trace.messages.push(structuredClone(event.data))
        if (kind === "marks") marksObserved = true
      }
      if (hold && held && marksObserved && !acknowledged) {
        acknowledged = true
        parent.postMessage({ desk: "fixture-marks-observed" }, event.origin)
      }
    }, { capture: true })
  }, holdStatus)
}

export async function markNumbers(document: Locator) {
  // The initial about:blank document already has an html element, but no marks layer.
  return document.locator("desk-marks-layer").evaluate((element) => {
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
        typeof binding.token !== "string" || !("path" in binding) || typeof binding.path !== "string") return []
      return [{ token: data.token, hasWidth: "width" in data, source, secret: binding.token, path: binding.path }]
    }) ?? [], side)
}

export async function releaseWidthReport(document: Locator) {
  await document.evaluate((element) => {
    const frame = element.ownerDocument.defaultView
    if (!frame?.frameStatusRelease) throw new Error("Missing width report release")
    frame.frameStatusRelease()
  })
}

export async function sendFrameMessages(
  page: Page, document: Locator, messages: readonly (Record<string, unknown> & { sequence: number })[],
) {
  const sequences = messages.map((message) => message.sequence)
  await document.evaluate((element, payloads) => {
    const frame = element.ownerDocument.defaultView
    const deskOrigin = frame?.frameTrace?.sender
    if (!frame || !deskOrigin) throw new Error("Missing frame response")
    for (const payload of payloads) frame.parent.postMessage(payload, deskOrigin)
  }, messages)
  await rendered(page, () => page.evaluate((sent) => sent.every((sequence) => window.deskTrace?.some(({ data }) =>
    typeof data === "object" && data !== null && "sequence" in data && data.sequence === sequence)), sequences), Boolean)
}

export async function sendFrameMessage(
  page: Page, document: Locator, message: Record<string, unknown>, sequence: number,
) {
  await sendFrameMessages(page, document, [{ ...message, sequence }])
}

export async function commit(page: Page) {
  const output = page.getByTestId("received-draft")
  const baseline = await output.getAttribute("data-commit")
  await page.evaluate(() => {
    if (!window.fixtureCommit) throw new Error("Missing fixture commit hook")
    window.fixtureCommit()
  })
  await expect(output).not.toHaveAttribute("data-commit", baseline ?? "")
  const marker = await output.getAttribute("data-commit")
  if (marker === null) throw new Error("Missing commit marker")
  return marker
}
