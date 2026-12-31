import { clampFraction } from "@easter-review-desk/review-state/lib/mark-view-drag"
import type { MarkPicture } from "@easter-review-desk/domain-schemas/mark"
import type { Rect } from "@easter-review-desk/frame-messages/frame-messages"
import { CaptureError } from "./capture-errors/reason"

type Box = { left: number; top: number; width: number; height: number }

function contentBox(element: Element): Box {
  const rect = element.getBoundingClientRect()
  return {
    left: rect.left + element.clientLeft,
    top: rect.top + element.clientTop,
    width: element.clientWidth,
    height: element.clientHeight,
  }
}

export function measureCapture(frame: HTMLIFrameElement) {
  const box = contentBox(frame)
  const viewportWidth = window.innerWidth
  let left = Math.max(0, box.left)
  let top = Math.max(0, box.top)
  let right = Math.min(viewportWidth, box.left + box.width)
  let bottom = Math.min(window.innerHeight, box.top + box.height)
  for (let node = frame.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (style.overflowX === "visible" && style.overflowY === "visible") continue
    const clip = contentBox(node)
    left = Math.max(left, clip.left)
    top = Math.max(top, clip.top)
    right = Math.min(right, clip.left + clip.width)
    bottom = Math.min(bottom, clip.top + clip.height)
  }
  return { box, viewportWidth, left, top, right, bottom }
}

export async function cropMark(
  src: string,
  measurement: ReturnType<typeof measureCapture>,
  view: Rect
): Promise<MarkPicture> {
  const { left, top, right, bottom } = measurement
  if (right <= left || bottom <= top) throw new CaptureError("empty")
  return cropImage(src, measurement, view).catch((cause: unknown) => {
    if (cause instanceof CaptureError) throw cause
    throw new CaptureError("image")
  })
}

async function cropImage(
  src: string,
  { box, viewportWidth, left, top, right, bottom }: ReturnType<typeof measureCapture>,
  view: Rect
): Promise<MarkPicture> {
  const image = new Image()
  image.src = src
  await image.decode()
  const scale = image.naturalWidth / viewportWidth
  const bound = (value: number, limit: number) => Math.min(limit, Math.max(0, Math.round(value * scale)))
  const x = bound(left, image.naturalWidth)
  const y = bound(top, image.naturalHeight)
  const width = bound(right, image.naturalWidth) - x
  const height = bound(bottom, image.naturalHeight) - y
  if (width <= 0 || height <= 0) throw new CaptureError("image")
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")
  if (!context) throw new CaptureError("image")
  context.drawImage(image, x, y, width, height, 0, 0, width, height)
  const fraction = (pixel: number, start: number, length: number) =>
    clampFraction((pixel * scale - start) / length)
  const selectionX = fraction(box.left + view.x * box.width, x, width)
  const selectionY = fraction(box.top + view.y * box.height, y, height)
  const png = canvas.toDataURL("image/png")
  if (png === "data:,") throw new CaptureError("image")
  return {
    src: png, width, height,
    x: selectionX, y: selectionY,
    w: fraction(box.left + (view.x + view.w) * box.width, x, width) - selectionX,
    h: fraction(box.top + (view.y + view.h) * box.height, y, height) - selectionY,
  }
}
