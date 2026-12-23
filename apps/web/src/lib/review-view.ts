import { config } from "../config"
import { widthMismatch } from "./review-logic"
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
  if ("sides" in review)
    return [...review.sides]
      .sort((a, b) => a.id.localeCompare(b.id))
      .flatMap((side) =>
        [...side.shots].sort((a, b) => b.width - a.width).slice(0, config.thumbnails.perSide)
      )
      .slice(0, Math.max(config.thumbnails.minimum, max))
  return reviewShots(review).slice(0, Math.max(config.thumbnails.minimum, max))
}
export function reviewWarnings(review: Review): { mismatch: boolean } {
  return { mismatch: reviewShots(review).some(widthMismatch) }
}
export function initialScreenFromSearch(
  search: string,
  state: Pick<DeskState, "reviews">
): Screen {
  const params = new URLSearchParams(search)
  const id = params.get("review" satisfies Screen["name"])
  if (id !== null) {
    if (state.reviews.some((review) => review.id === id))
      return { name: "review", reviewId: id }
    return { name: "inbox" }
  }
  if (params.get("screen") === "submissions") return { name: "submissions" }
  if (params.get("screen") === "decisions") return { name: "decisions" }
  return { name: "inbox" }
}
