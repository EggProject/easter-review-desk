import type { ImageReview, Shot, Side } from "./types"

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
