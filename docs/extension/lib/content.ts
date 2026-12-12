import {
  captureFailure,
  parseAppRequest,
  parseRuntimeReply,
  type RuntimeRequest,
} from "./messages"
import { allowedOrigin } from "./origin"

type ContentWindow = {
  origin: string
  postMessage(message: unknown, targetOrigin: string): void
}

type Runtime = { sendMessage(message: RuntimeRequest): Promise<unknown> }
type WindowMessage = { source: unknown; data: unknown }

export function createContentHandler(window: ContentWindow, runtime: Runtime) {
  return async function handle(event: WindowMessage) {
    if (event.source !== window) return
    const request = parseAppRequest(event.data)
    if (!request) return
    const origin = window.origin
    const target = origin === "null" ? "*" : origin
    const capture = request.reviewDesk === "capture"
    const allowed = allowedOrigin(origin)
    try {
      const response = await runtime.sendMessage(request)
      const answer = parseRuntimeReply(response)
      if (answer && (allowed || answer.reviewDesk === "refused")) {
        window.postMessage(answer, target)
      }
    } catch (error) {
      if (capture && allowed) {
        window.postMessage(captureFailure(request.id, error), target)
      }
    }
  }
}
