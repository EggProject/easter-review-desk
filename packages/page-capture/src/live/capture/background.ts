import { Option } from "effect"
import { decodeCaptureRequest, type CaptureReply } from "./messages.ts"

interface CaptureTab {
  active: boolean
  windowId: number
  url?: string | undefined
}

export interface LiveCaptureBrowser {
  restrictedPage(url: string | undefined): boolean
  runtime: { id: string; getURL(path: string): string }
  tabs: {
    get(tabId: number): Promise<CaptureTab>
    captureVisibleTab(windowId: number, options: { format: "png" }): Promise<string>
  }
}

export interface LiveSender {
  id?: string | undefined
  url?: string | undefined
  tab?: { id?: number | undefined } | undefined
}

async function capture(browser: LiveCaptureBrowser, id: string, tabId: number): Promise<CaptureReply> {
  const tab = await browser.tabs.get(tabId).catch(() => undefined)
  if (!tab) return { live: "failed", id, reason: "tab" }
  if (browser.restrictedPage(tab.url)) return { live: "refused", id, reason: "restricted" }
  if (!tab.active) return { live: "refused", id, reason: "inactive" }

  const dataUrl = await browser.tabs.captureVisibleTab(tab.windowId, { format: "png" }).catch(() => undefined)
  if (dataUrl === undefined) return { live: "failed", id, reason: "capture" }

  const after = await browser.tabs.get(tabId).catch(() => undefined)
  if (!after || !after.active || after.windowId !== tab.windowId || after.url !== tab.url) {
    return { live: "refused", id, reason: "inactive" }
  }
  return { live: "captured", id, dataUrl }
}

export function createLiveCaptureHandler(browser: LiveCaptureBrowser) {
  function fromPanel(sender: LiveSender): boolean {
    return sender.id === browser.runtime.id &&
      sender.tab === undefined &&
      sender.url === browser.runtime.getURL("sidepanel.html")
  }

  return (value: unknown, sender: LiveSender): Promise<CaptureReply> | undefined => {
    const request = Option.getOrUndefined(decodeCaptureRequest(value))
    if (!request) return undefined
    if (sender.id !== browser.runtime.id) return undefined
    if (!fromPanel(sender)) return Promise.resolve({ live: "refused", id: request.id, reason: "panel" })
    return capture(browser, request.id, request.tabId)
  }
}
