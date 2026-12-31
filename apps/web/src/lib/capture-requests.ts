import { config } from "@easter-review-desk/review-state/config"
import { captureReplyFrom, postCaptureRequest } from "./capture-bridge"
import { CaptureError, captureReplyError } from "./capture-errors/reason"

export function requestTabCapture() {
  return new Promise<string>((resolve, reject) => {
    const id = crypto.randomUUID()
    function clear() {
      clearTimeout(timer)
      window.removeEventListener("message", receive)
    }
    function receive(event: MessageEvent<unknown>) {
      const reply = captureReplyFrom(event)
      if (!reply || reply.id !== id || reply.reviewDesk === "ready") return
      clear()
      if (reply.reviewDesk === "captured") resolve(reply.dataUrl)
      else reject(captureReplyError(reply))
    }
    const timer = setTimeout(() => {
      clear()
      reject(new CaptureError("timeout"))
    }, config.capture.requestMs)
    window.addEventListener("message", receive)
    postCaptureRequest({ reviewDesk: "capture", id })
  })
}
