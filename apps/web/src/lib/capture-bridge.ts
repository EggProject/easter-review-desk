import { captureReply } from "@easter-review-desk-mcp/contract/extension/reply"
import type { CaptureRequest } from "@easter-review-desk-mcp/contract/extension/request"
import { Option, Schema } from "effect"

const decodeReply = Schema.decodeUnknownOption(captureReply)

export function captureReplyFrom(event: MessageEvent<unknown>) {
  if (event.source !== window || event.origin !== window.location.origin) return
  return Option.getOrUndefined(decodeReply(event.data))
}

export function postCaptureRequest(request: CaptureRequest) {
  window.postMessage(request, window.location.origin)
}
