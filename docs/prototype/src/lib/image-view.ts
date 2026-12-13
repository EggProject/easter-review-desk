import type { ImageReview, Marker, Shot, Side } from "./types"

export type ImageView = "side" | "stack" | "slider" | "fade" | "difference"

/** Marks are drawn on the views that show each picture on its own. */
export function viewShowsMarks(view: ImageView): boolean {
  return view === "side" || view === "stack"
}

export function availableWidths(review: ImageReview): number[] {
  return [
    ...new Set(
      review.sides.flatMap((side) => side.shots.map((shot) => shot.width))
    ),
  ].sort((a, b) => a - b)
}

export function startWidth(review: ImageReview): number {
  const marker = [...review.markers]
    .sort((a, b) => a.n - b.n)
    .find((item) => item.width !== undefined)
  return marker?.width ?? availableWidths(review)[0]
}

export function shotAt(side: Side, width: number): Shot | undefined {
  return side.shots.find((shot) => shot.width === width)
}

export function markersFor(
  review: ImageReview,
  sideId: "a" | "b",
  width: number
): Marker[] {
  return review.markers
    .filter((marker) => marker.sideId === sideId && marker.width === width)
    .sort((a, b) => a.n - b.n)
}

type Point = { x: number; y: number }
type Rect = Pick<Marker, "x" | "y" | "w" | "h">

function clampFraction(value: number): number {
  return Math.max(0, Math.min(1, value))
}

export function rectFromDrag(start: Point, end: Point): Rect | null {
  const x = clampFraction(Math.min(start.x, end.x))
  const y = clampFraction(Math.min(start.y, end.y))
  const w = clampFraction(Math.max(start.x, end.x)) - x
  const h = clampFraction(Math.max(start.y, end.y)) - y
  // Subtracting fractional endpoints can round an exact minimum down.
  if (w + Number.EPSILON < 0.02 || h + Number.EPSILON < 0.02) return null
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

// The browser keeps the pictures still when a form opens or closes above the view. It does not
// while what stands above the form is on screen, and then the view scrolls by the room the form takes.
export function formScrollShift(tops: {
  aboveBottom: number
  viewTop: number
  formTop: number
  belowTop: number
}): number {
  return tops.aboveBottom > tops.viewTop ? tops.belowTop - tops.formTop : 0
}

// How far the pictures slide down so that a frame drawn where the form now stands shows under it,
// with the same gap the form keeps from the pictures.
export function frameUncoverShift(tops: {
  frameTop: number
  formBottom: number
}): number {
  return Math.max(0, tops.formBottom + 16 - tops.frameTop)
}
