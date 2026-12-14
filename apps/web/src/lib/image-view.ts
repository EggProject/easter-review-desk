import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { Shot, Side } from "@easter-review-desk-mcp/contract/domain/media"
import type { Review } from "./types"

export type ImageReview = Extract<
  Review,
  { kind: "before-after" | "spec-vs-result" | "reference-vs-ours" | "single" }
>

export type ImageView = "side" | "stack" | "slider" | "fade" | "difference"

export { draftAfterDrag, rectFromDrag } from "./mark-view-drag"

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
  return marker?.width ?? availableWidths(review)[0] ?? 0
}

export function shotAt(side: Side, width: number): Shot | undefined {
  return side.shots.find((shot) => shot.width === width)
}

export function markersFor(
  review: ImageReview,
  sideId: Side["id"],
  width: number
): Marker[] {
  return review.markers
    .filter((marker) => marker.sideId === sideId && marker.width === width)
    .sort((a, b) => a.n - b.n)
}

// How far the pictures slide down so that a frame drawn where the form now stands shows under it,
// with the same gap the form keeps from the pictures.
export function frameUncoverShift(tops: {
  frameTop: number
  formBottom: number
}): number {
  return Math.max(0, tops.formBottom + 16 - tops.frameTop)
}

export function uncoverPlan(state: {
  frameTop: number
  formBottom: number
  scrollTop: number
}): { scrollDelta: number; spacer: number } {
  const shift = frameUncoverShift(state)
  const scrollDelta = Math.min(Math.max(0, state.scrollTop), shift)
  return { scrollDelta, spacer: shift - scrollDelta }
}
