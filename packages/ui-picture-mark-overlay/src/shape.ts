import { clampFraction } from "@easter-review-desk/review-state/lib/mark-view-drag"
import type { Html } from "effect/ui/html"

export interface MarkPoint {
  readonly x: number
  readonly y: number
}

export interface MarkRectLike {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export const percentage = (value: number): string => `${String(value * 100)}%`

export const rectangleStyle = (rect: MarkRectLike) => ({
  left: percentage(rect.x),
  top: percentage(rect.y),
  width: percentage(rect.w),
  height: percentage(rect.h)
})

export const previewStyle = (start: MarkPoint, end: MarkPoint) => ({
  left: percentage(Math.min(start.x, end.x)),
  top: percentage(Math.min(start.y, end.y)),
  right: percentage(1 - Math.max(start.x, end.x)),
  bottom: percentage(1 - Math.max(start.y, end.y))
})

export const pointInBox = (
  box: Html.Rect,
  clientX: number,
  clientY: number
): MarkPoint | undefined => {
  if (box.width <= 0 || box.height <= 0) return undefined
  return {
    x: clampFraction((clientX - box.left) / box.width),
    y: clampFraction((clientY - box.top) / box.height)
  }
}
