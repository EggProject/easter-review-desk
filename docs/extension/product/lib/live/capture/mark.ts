import type { Box } from "@easter-review-desk-mcp/mark-engine/anchor"

export const markDragThreshold = 6

export interface Point {
  x: number
  y: number
}

export function dragBox(start: Point, end: Point): Box | null {
  const dx = end.x - start.x
  const dy = end.y - start.y
  if (Math.hypot(dx, dy) < markDragThreshold) return null
  return {
    left: Math.min(end.x, start.x),
    top: Math.min(end.y, start.y),
    width: Math.abs(dx),
    height: Math.abs(dy),
  }
}

export function markText(value: string | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").slice(0, 200)
}
