import { isCaptureReply, isCaptureRequest } from "@easter-review-desk/extension-messages/guard"
import type { CaptureRequest } from "@easter-review-desk/extension-messages/request"
import type { ServerAddressStorage } from "@easter-review-desk/extension-sign-in/address-storage"
import { captureFailure } from "./capture-failure.ts"
import { allowedOrigin } from "./origin.ts"

interface ContentWindow {
  origin: string
  top: unknown
  postMessage(message: unknown, targetOrigin: string): void
}

interface Runtime {
  sendMessage(message: CaptureRequest): Promise<unknown>
}

export function createContentHandler(
  window: ContentWindow,
  runtime: Runtime,
  storage: Pick<ServerAddressStorage, "get">,
) {
  return async function handle(event: { source: unknown; data: unknown }) {
    if (event.source !== window) return
    const request = event.data
    if (!isCaptureRequest(request)) return

    const origin = window.origin
    const target = origin === "null" ? "*" : origin
    const allowed = await allowedOrigin(storage, origin) && window.top === window
    try {
      const answer = await runtime.sendMessage(request)
      if (isCaptureReply(answer) && answer.id === request.id && (allowed || answer.reviewDesk === "refused")) {
        window.postMessage(answer, target)
      }
    } catch (error) {
      if (request.reviewDesk === "capture" && allowed) {
        window.postMessage(captureFailure(request.id, error), target)
      }
    }
  }
}
