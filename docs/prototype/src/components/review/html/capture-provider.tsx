import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react"
import {
  bridgeState,
  bridgeTargetOrigin,
  captureGeometry,
  isOwnBridgeEvent,
  parseBridgeMessage,
  routeBridgeMessage,
  visibleBox,
  type Box,
  type BridgeState,
} from "@/lib/capture-bridge"
import {
  createCaptureRequests,
  type CaptureAnswer,
} from "@/lib/capture-requests"
import { frameToken } from "@/lib/html-marks"
type Capture =
  | {
      ok: true
      src: string
      width: number
      height: number
      cut: { x: number; y: number; w: number; h: number }
    }
  | { ok: false; error: string }
type Bridge = {
  state: BridgeState
  capture(frame: HTMLIFrameElement): Promise<Capture>
}
const Context = createContext<Bridge | null>(null)

function contentBox(element: HTMLElement): Box {
  const rect = element.getBoundingClientRect()
  return {
    left: rect.left + element.clientLeft,
    top: rect.top + element.clientTop,
    width: element.clientWidth,
    height: element.clientHeight,
  }
}
function frameBox(frame: HTMLIFrameElement) {
  const viewportWidth = window.innerWidth
  const box = contentBox(frame)
  const clips: Box[] = [
    { left: 0, top: 0, width: viewportWidth, height: window.innerHeight },
  ]
  for (let node = frame.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (style.overflowX !== "visible" || style.overflowY !== "visible")
      clips.push(contentBox(node))
  }
  return { box, visible: visibleBox(box, clips), viewportWidth }
}
function loadPicture(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = src
  })
}
async function cutPicture(
  measurement: ReturnType<typeof frameBox>,
  dataUrl: string
): Promise<Capture> {
  const image = await loadPicture(dataUrl)
  if (!image) return { ok: false, error: "image" }
  const geometry = captureGeometry(
    measurement.box,
    measurement.visible,
    measurement.viewportWidth,
    image
  )
  if (!geometry) return { ok: false, error: "empty" }
  const { crop, width, height, cut } = geometry
  const canvas = document.createElement("canvas")
  canvas.width = crop.w
  canvas.height = crop.h
  const context = canvas.getContext("2d")
  if (!context) return { ok: false, error: "image" }
  context.drawImage(image, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h)
  return {
    ok: true,
    src: canvas.toDataURL("image/png"),
    width,
    height,
    cut,
  }
}
function useCaptureRequest(requests: ReturnType<typeof createCaptureRequests>) {
  const capture = useCallback(
    async (frame: HTMLIFrameElement): Promise<Capture> => {
      const measurement = frameBox(frame)
      const id = frameToken(crypto.getRandomValues(new Uint8Array(16)))
      const answer = await new Promise<CaptureAnswer | null>((resolve) => {
        requests.register(id, resolve)
        window.postMessage(
          { reviewDesk: "capture", id },
          bridgeTargetOrigin(window.origin)
        )
      })
      if (!answer) return { ok: false, error: "timeout" }
      if (answer.reviewDesk === "refused")
        return { ok: false, error: "refused" }
      if (answer.reviewDesk === "capture-failed")
        return { ok: false, error: answer.error }
      return cutPicture(measurement, answer.dataUrl)
    },
    [requests]
  )
  return capture
}
function useBridge(): Bridge {
  const [state, setState] = useState<BridgeState>("checking")
  const [requests] = useState(createCaptureRequests)
  useEffect(() => {
    const id = frameToken(crypto.getRandomValues(new Uint8Array(16)))
    const timer = setTimeout(
      () => setState((value) => bridgeState(value, "timeout")),
      1500
    )
    function receive(event: MessageEvent) {
      if (!isOwnBridgeEvent(event, window, window.origin)) return
      const message = parseBridgeMessage(event.data)
      if (!message) return
      const route = routeBridgeMessage(message, id)
      if (route.hello) {
        const hello = route.hello
        setState((value) => bridgeState(value, hello))
      }
      if (route.request) requests.receive(route.request)
    }
    window.addEventListener("message", receive)
    window.postMessage(
      { reviewDesk: "hello", id },
      bridgeTargetOrigin(window.origin)
    )
    return () => {
      clearTimeout(timer)
      window.removeEventListener("message", receive)
      requests.clear()
    }
  }, [requests])
  const capture = useCaptureRequest(requests)
  return { state, capture }
}
export function CaptureProvider({ children }: { children: ReactNode }) {
  const bridge = useBridge()
  return <Context.Provider value={bridge}>{children}</Context.Provider>
}
export function useCapture() {
  const value = useContext(Context)
  if (!value) throw new Error("Capture provider is missing")
  return value
}
