import { Schema } from "effect"
import { ReviewStatus } from "@easter-review-desk/domain-schemas/review"

/**
 * The fields of a review the frame needs to find its neighbours in the
 * waiting queue. A full domain `Review` satisfies this shape.
 */
export const ReviewQueueEntry = Schema.Struct({
  id: Schema.String,
  status: ReviewStatus,
  createdAt: Schema.String
})
export type ReviewQueueEntry = typeof ReviewQueueEntry.Type

/**
 * Where the displayed review stands among the reviews waiting for the user,
 * oldest first, and the ids of its neighbours. When the review is not
 * waiting for the user, `index` is `-1`, `previousId` is absent and `nextId`
 * points at the oldest waiting review, if there is one.
 */
export interface ReviewNeighbours {
  readonly index: number
  readonly total: number
  readonly previousId?: string | undefined
  readonly nextId?: string | undefined
}

/**
 * The position of `reviewId` in the waiting queue and its neighbours. Only
 * reviews with status `waiting-user` count; they are ordered by `createdAt`,
 * oldest first.
 */
export const waitingNeighbours = (
  reviews: ReadonlyArray<ReviewQueueEntry>,
  reviewId: string
): ReviewNeighbours => {
  const waiting = reviews
    .filter((review) => review.status === "waiting-user")
    .slice()
    .sort(
      (left, right) =>
        Date.parse(left.createdAt) - Date.parse(right.createdAt)
    )
  const index = waiting.findIndex((review) => review.id === reviewId)
  const previous = waiting[index - 1]
  const next = waiting[index + 1]
  return {
    index,
    total: waiting.length,
    ...(previous === undefined ? {} : { previousId: previous.id }),
    ...(next === undefined ? {} : { nextId: next.id })
  }
}
