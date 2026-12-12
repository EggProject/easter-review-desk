import {
  captureFailure,
  parseAppRequest,
  parseFrameOffset,
  parseRuntimeReply,
  type AppRequest,
  type FrameOffset,
  type RuntimeRequest,
} from "./messages"
import { addFrameOffset } from "./offset"
import { allowedOrigin } from "./origin"

type FrameElement = {
  contentWindow?: unknown
  clientLeft: number
  clientTop: number
  getBoundingClientRect(): { left: number; top: number }
}

type MessageTarget = {
  postMessage(message: unknown, targetOrigin: string): void
}

type FrameWindow = MessageTarget & {
  top: unknown
  parent: MessageTarget
  innerWidth: number
  location: { origin: string }
  document: {
    querySelectorAll(selector: "iframe, frame"): ArrayLike<FrameElement>
  }
}

type Runtime = { sendMessage(message: RuntimeRequest): Promise<unknown> }
type FrameMessage = { source: unknown; data: unknown }

export function createContentHandler(window: FrameWindow, runtime: Runtime) {
  async function forwardOffset(offset: FrameOffset) {
    if (window === window.top) {
      await runtime.sendMessage({ ...offset, viewportWidth: window.innerWidth })
      return
    }
    window.parent.postMessage(offset, "*")
  }

  async function relay(request: AppRequest) {
    const origin = window.location.origin
    const target = origin === "null" ? "*" : origin
    const capture = request.reviewDesk === "capture"
    const allowed = allowedOrigin(origin)
    try {
      const offset =
        capture && allowed
          ? forwardOffset({ reviewDesk: "offset", id: request.id, x: 0, y: 0 })
          : undefined
      const [response] = await Promise.all([
        runtime.sendMessage(request),
        offset,
      ])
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

  return async function handle(event: FrameMessage) {
    if (event.source === window) {
      const request = parseAppRequest(event.data)
      if (request) await relay(request)
      return
    }
    const offset = parseFrameOffset(event.data)
    if (!offset || !event.source) return
    const frame = Array.from(
      window.document.querySelectorAll("iframe, frame")
    ).find((element) => element.contentWindow === event.source)
    if (!frame) return
    const position = addFrameOffset(
      offset,
      frame.getBoundingClientRect(),
      frame
    )
    await forwardOffset({ ...offset, ...position }).catch(() => undefined)
  }
}
