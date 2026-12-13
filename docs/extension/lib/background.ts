import {
  captureFailure,
  parseRuntimeRequest,
  type RuntimeReply,
} from "./messages"
import { allowedOrigin } from "./origin"

type CaptureBrowser = {
  runtime: { getManifest(): { version: string } }
  tabs: {
    get(tabId: number): Promise<{ active: boolean; windowId: number }>
    captureVisibleTab(
      windowId: number,
      options: { format: "png" }
    ): Promise<string>
  }
}

type Sender = {
  origin?: string
  frameId?: number
  tab?: { id?: number; windowId?: number; active?: boolean }
}

type Capture = {
  id: string
  tabId: number
  windowId: number
}

async function capture(
  browser: CaptureBrowser,
  request: Capture
): Promise<RuntimeReply> {
  const { id, tabId, windowId } = request
  const before = await browser.tabs.get(tabId)
  if (!before.active || before.windowId !== windowId) {
    return captureFailure(id, "inactive")
  }
  const dataUrl = await browser.tabs.captureVisibleTab(windowId, {
    format: "png",
  })
  const after = await browser.tabs.get(tabId)
  if (!after.active || after.windowId !== windowId) {
    return captureFailure(id, "inactive")
  }
  return { reviewDesk: "captured", id, dataUrl }
}

export function createBackgroundHandler(browser: CaptureBrowser) {
  return function handle(
    value: unknown,
    sender: Sender
  ): RuntimeReply | Promise<RuntimeReply> | undefined {
    const request = parseRuntimeRequest(value)
    if (!request) return
    const { id, reviewDesk } = request
    const tabId = sender.tab?.id
    if (reviewDesk === "hello" && !sender.tab) return
    if (!allowedOrigin(sender.origin) || sender.frameId !== 0) {
      return { reviewDesk: "refused", id }
    }
    if (reviewDesk === "hello") {
      return {
        reviewDesk: "ready",
        id,
        version: browser.runtime.getManifest().version,
      }
    }
    const windowId = sender.tab?.windowId
    if (tabId === undefined || windowId === undefined) {
      return captureFailure(id, "tab")
    }
    if (!sender.tab?.active) {
      return captureFailure(id, "inactive")
    }
    return capture(browser, { id, tabId, windowId }).catch((error: unknown) =>
      captureFailure(id, error)
    )
  }
}
