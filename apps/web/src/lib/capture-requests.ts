import { captureReplyFrom, postCaptureRequest } from "./capture-bridge"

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
      else reject(new Error(reply.reviewDesk === "capture-failed" ? reply.error : "A bővítmény ezt a címet nem szolgálja ki."))
    }
    const timer = setTimeout(() => {
      clear()
      reject(new Error("A bővítmény nem válaszolt időben."))
    }, 3000)
    window.addEventListener("message", receive)
    postCaptureRequest({ reviewDesk: "capture", id })
  })
}
