import { neighbourWaitingIds, widthMismatch } from "./review-logic"
import type { DeskState, Review, Screen, Shot } from "./types"

export function reviewShots(review: Review): Shot[] {
  if ("sides" in review)
    return [...review.sides]
      .sort((a, b) => a.id.localeCompare(b.id))
      .flatMap((side) => [...side.shots].sort((a, b) => a.width - b.width))
  if (review.kind === "variants")
    return [
      ...(review.current ? [review.current] : []),
      ...review.options.flatMap((option) => (option.shot ? [option.shot] : [])),
    ]
  if (review.kind === "batch") return review.frames.map((frame) => frame.shot)
  return []
}
export function reviewThumbs(review: Review, max: number): Shot[] {
  if (
    "sides" in review &&
    (review.kind === "single" || review.sides.length === 2)
  )
    return [...review.sides]
      .sort((a, b) => a.id.localeCompare(b.id))
      .flatMap((side) =>
        [...side.shots].sort((a, b) => b.width - a.width).slice(0, 1)
      )
      .slice(0, Math.max(0, max))
  return reviewShots(review).slice(0, Math.max(0, max))
}
export function reviewWarnings(review: Review): {
  stale: boolean
  mismatch: boolean
} {
  const shots = reviewShots(review)
  return {
    stale: shots.some((shot) => shot.stale),
    mismatch: shots.some(widthMismatch),
  }
}
// undefined: the list stays where the viewer draws it. null: the lower panel is not mounted yet.
export function lowerPanelTarget<T>(
  lowerPanel: boolean,
  wide: boolean,
  element: T | null
): T | null | undefined {
  return lowerPanel && wide ? element : undefined
}
export function nextDecisionId(state: DeskState): string {
  return `D-${String(Math.max(0, ...state.decisions.map((decision) => Number(decision.id.slice(2)))) + 1).padStart(4, "0")}`
}
export function screenAfterDecision(
  state: DeskState,
  reviewId: string
): Screen {
  const { next, prev } = neighbourWaitingIds(state, reviewId)
  const waitingId = next ?? prev
  return waitingId ? { name: "review", reviewId: waitingId } : { name: "inbox" }
}
export function initialScreenFromSearch(
  search: string,
  state: DeskState
): Screen {
  const params = new URLSearchParams(search)
  const id = params.get("review")
  if (id !== null) {
    if (state.reviews.some((review) => review.id === id))
      return { name: "review", reviewId: id }
    return { name: "inbox" }
  }
  if (params.get("screen") === "submissions") return { name: "submissions" }
  if (params.get("screen") === "decisions") return { name: "decisions" }
  return { name: "inbox" }
}
