import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import {
  bridgeState,
  cropOf,
  parseBridgeMessage,
  visibleBox,
  type Box,
  type BridgeMessage,
  type BridgeState,
} from "@/lib/capture-bridge"

type Answer = Extract<
  BridgeMessage,
  { reviewDesk: "captured" | "capture-failed" | "refused" }
>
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
  const box = contentBox(frame)
  const clips: Box[] = [
    { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight },
  ]
  for (let node = frame.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (style.overflowX !== "visible" || style.overflowY !== "visible")
      clips.push(contentBox(node))
  }
  return { box, visible: visibleBox(box, clips) }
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
  frame: HTMLIFrameElement,
  answer: Extract<Answer, { reviewDesk: "captured" }>
): Promise<Capture> {
  const image = await loadPicture(answer.dataUrl)
  if (!image) return { ok: false, error: "image" }
  const { box, visible } = frameBox(frame)
  const crop = cropOf(visible, answer, image)
  const canvas = document.createElement("canvas")
  canvas.width = crop.w
  canvas.height = crop.h
  const context = canvas.getContext("2d")
  if (!context || !crop.w || !crop.h || !box.width || !box.height)
    return { ok: false, error: "image" }
  context.drawImage(image, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h)
  return {
    ok: true,
    src: canvas.toDataURL("image/png"),
    width: visible.width,
    height: visible.height,
    cut: {
      x: (visible.left - box.left) / box.width,
      y: (visible.top - box.top) / box.height,
      w: visible.width / box.width,
      h: visible.height / box.height,
    },
  }
}
export function CaptureProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BridgeState>("checking")
  const pending = useRef(new Map<string, (answer: Answer) => void>())
  useEffect(() => {
    const id = crypto.randomUUID()
    const timer = setTimeout(
      () => setState((value) => bridgeState(value, "timeout")),
      1500
    )
    function receive(event: MessageEvent) {
      if (event.source !== window || event.origin !== window.location.origin)
        return
      const message = parseBridgeMessage(event.data)
      if (!message) return
      if (
        message.id === id &&
        (message.reviewDesk === "ready" || message.reviewDesk === "refused")
      ) {
        setState((value) => bridgeState(value, message.reviewDesk))
      }
      if (message.reviewDesk !== "ready")
        pending.current.get(message.id)?.(message)
    }
    window.addEventListener("message", receive)
    window.postMessage({ reviewDesk: "hello", id }, window.location.origin)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("message", receive)
    }
  }, [])
  const capture = useCallback(
    async (frame: HTMLIFrameElement): Promise<Capture> => {
      const id = crypto.randomUUID()
      const answer = await new Promise<Answer | null>((resolve) => {
        const timer = setTimeout(() => {
          pending.current.delete(id)
          resolve(null)
        }, 3000)
        pending.current.set(id, (value) => {
          clearTimeout(timer)
          pending.current.delete(id)
          resolve(value)
        })
        window.postMessage(
          { reviewDesk: "capture", id },
          window.location.origin
        )
      })
      if (!answer) return { ok: false, error: "timeout" }
      if (answer.reviewDesk === "refused")
        return { ok: false, error: "refused" }
      if (answer.reviewDesk === "capture-failed")
        return { ok: false, error: answer.error }
      return cutPicture(frame, answer)
    },
    []
  )
  return (
    <Context.Provider value={{ state, capture }}>{children}</Context.Provider>
  )
}
export function useCapture() {
  const value = useContext(Context)
  if (!value) throw new Error("Capture provider is missing")
  return value
}
