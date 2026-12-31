import { config } from "@easter-review-desk/review-state/config"
import { captureReply } from "@easter-review-desk/extension-messages/reply"
import type { CaptureRequest } from "@easter-review-desk/extension-messages/request"
import { Option, Schema } from "effect"

const decodeReply = Schema.decodeUnknownOption(captureReply)
export type CaptureBridgeState = "checking" | "ready" | "missing" | "refused"

export function captureReplyFrom(event: MessageEvent<unknown>) {
  if (event.source !== window || event.origin !== window.location.origin) return
  return Option.getOrUndefined(decodeReply(event.data))
}

export function observeCaptureBridge(onChange: (state: CaptureBridgeState) => void) {
  const id = crypto.randomUUID()
  const timer = window.setTimeout(() => { onChange("missing") }, config.capture.availabilityMs)

  function receive(event: MessageEvent<unknown>) {
    const reply = captureReplyFrom(event)
    if (reply?.id !== id || (reply.reviewDesk !== "ready" && reply.reviewDesk !== "refused")) return
    window.clearTimeout(timer)
    onChange(reply.reviewDesk)
    if (reply.reviewDesk === "ready") window.removeEventListener("message", receive)
  }

  window.addEventListener("message", receive)
  postCaptureRequest({ reviewDesk: "hello", id })
  return () => {
    window.clearTimeout(timer)
    window.removeEventListener("message", receive)
  }
}

export function postCaptureRequest(request: CaptureRequest) {
  window.postMessage(request, window.location.origin)
}
