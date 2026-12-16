import type { MarkPicture } from "@easter-review-desk-mcp/contract/domain/mark"
import type { Rect } from "@easter-review-desk-mcp/contract/frame/messages"
import { CaptureError } from "./capture-errors/reason"

export function measureCapture(frame: HTMLIFrameElement) {
  const box = frame.getBoundingClientRect()
  const viewportWidth = window.innerWidth
  let left = Math.max(0, box.left)
  let top = Math.max(0, box.top)
  let right = Math.min(viewportWidth, box.right)
  let bottom = Math.min(window.innerHeight, box.bottom)
  for (let node = frame.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (style.overflowX === "visible" && style.overflowY === "visible") continue
    const rect = node.getBoundingClientRect()
    if (style.overflowX !== "visible") {
      left = Math.max(left, rect.left + node.clientLeft)
      right = Math.min(right, rect.left + node.clientLeft + node.clientWidth)
    }
    if (style.overflowY !== "visible") {
      top = Math.max(top, rect.top + node.clientTop)
      bottom = Math.min(bottom, rect.top + node.clientTop + node.clientHeight)
    }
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
    Math.min(1, Math.max(0, (pixel * scale - start) / length))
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
