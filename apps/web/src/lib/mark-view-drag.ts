import { config } from "../config"
import { coordinateBounds, type Marker } from "@easter-review-desk-mcp/contract/domain/mark"

type Point = { x: number; y: number }
type Rect = Pick<Marker, "x" | "y" | "w" | "h">

export function clampFraction(value: number): number {
  return Math.max(coordinateBounds.minimum, Math.min(coordinateBounds.maximum, value))
}

export function rectFromDrag(start: Point, end: Point): Rect | null {
  const x = clampFraction(Math.min(start.x, end.x))
  const y = clampFraction(Math.min(start.y, end.y))
  const w = clampFraction(Math.max(start.x, end.x)) - x
  const h = clampFraction(Math.max(start.y, end.y)) - y
  // Subtracting fractional endpoints can round an exact minimum down.
  if (w + Number.EPSILON < config.marks.minDrag || h + Number.EPSILON < config.marks.minDrag) return null
  return { x, y, w, h }
}

export function draftAfterDrag(
  current: (Rect & { note: string }) | null,
  rect: Rect
): Rect & { note: string }
export function draftAfterDrag(
  current: (Rect & { note: string }) | null,
  rect: Rect | null
): (Rect & { note: string }) | null
export function draftAfterDrag(
  current: (Rect & { note: string }) | null,
  rect: Rect | null
): (Rect & { note: string }) | null {
  if (!rect) return current
  return { ...rect, note: current?.note ?? "" }
}
