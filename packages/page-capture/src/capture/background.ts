import { decodeRuntimeRequest } from "@easter-review-desk/extension-messages/extension-messages"
import type { CaptureReply } from "@easter-review-desk/extension-messages/reply"
import type { CaptureRequest } from "@easter-review-desk/extension-messages/request"
import { Effect, Option } from "effect"
import type { ServerAddressStorage } from "@easter-review-desk/extension-sign-in/address-storage"
import { captureFailure } from "./capture-failure.ts"
import { allowedOrigin } from "./origin.ts"

const missingTab: keyof Sender = "tab"

interface CaptureBrowser {
  runtime: { getManifest(): { version: string } }
  tabs: {
    get(tabId: number): Promise<{ active: boolean; windowId: number }>
    captureVisibleTab(windowId: number, options: { format: "png" }): Promise<string>
  }
}

interface Sender {
  origin?: string | undefined
  frameId?: number | undefined
  tab?: { id?: number | undefined; windowId?: number | undefined; active?: boolean | undefined } | undefined
}

async function capture(browser: CaptureBrowser, id: string, tabId: number, windowId: number): Promise<CaptureReply> {
  const before = await browser.tabs.get(tabId)
  if (!before.active || before.windowId !== windowId) return captureFailure(id, "inactive")

  const dataUrl = await browser.tabs.captureVisibleTab(windowId, { format: "png" })

  const after = await browser.tabs.get(tabId)
  if (!after.active || after.windowId !== windowId) return captureFailure(id, "inactive")

  return { reviewDesk: "captured", id, dataUrl }
}

export function createBackgroundHandler(browser: CaptureBrowser, storage: Pick<ServerAddressStorage, "get">) {
  async function handleRequest({ id, reviewDesk }: CaptureRequest, sender: Sender): Promise<CaptureReply> {
    if (!(await allowedOrigin(storage, sender.origin)) || sender.frameId !== 0) {
      return { reviewDesk: "refused", id }
    }
    if (reviewDesk === "hello") {
      return { reviewDesk: "ready", id, version: browser.runtime.getManifest().version }
    }
    const tabId = sender.tab?.id
    const windowId = sender.tab?.windowId
    if (tabId === undefined || windowId === undefined) return captureFailure(id, missingTab)
    if (!sender.tab?.active) return captureFailure(id, "inactive")

    return capture(browser, id, tabId, windowId).catch((error: unknown) => captureFailure(id, error))
  }

  return (value: unknown, sender: Sender): Promise<CaptureReply> | undefined => {
    const request = Option.getOrUndefined(Effect.runSync(Effect.option(decodeRuntimeRequest(value))))
    if (!request || (request.reviewDesk === "hello" && !sender.tab)) return

    return handleRequest(request, sender)
  }
}
