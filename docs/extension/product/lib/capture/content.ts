import { decodeAppRequest, decodeRuntimeReply } from "@easter-review-desk-mcp/contract/extension/decode"
import type { CaptureRequest } from "@easter-review-desk-mcp/contract/extension/request"
import { Effect, Option } from "effect"
import type { ServerAddressStorage } from "../config/server-address.ts"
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
    const request = Option.getOrUndefined(Effect.runSync(Effect.option(decodeAppRequest(event.data))))
    if (!request) return

    const origin = window.origin
    const target = origin === "null" ? "*" : origin
    const allowed = await allowedOrigin(storage, origin) && window.top === window
    try {
      const response = await runtime.sendMessage(request)
      const answer = Option.getOrUndefined(Effect.runSync(Effect.option(decodeRuntimeReply(response))))
      if (answer?.id === request.id && (allowed || answer.reviewDesk === "refused")) {
        window.postMessage(answer, target)
      }
    } catch (error) {
      if (request.reviewDesk === "capture" && allowed) {
        window.postMessage(captureFailure(request.id, error), target)
      }
    }
  }
}
