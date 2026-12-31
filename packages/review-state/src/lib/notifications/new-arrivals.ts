import type { Review } from "../types.ts"

export function observeWaitingArrivals(
  seen: Set<string>,
  reviews: readonly Review[]
): Review[] {
  const arrivals: Review[] = []
  for (const review of reviews) {
    if (seen.has(review.id)) continue
    seen.add(review.id)
    if (review.status === "waiting-user") arrivals.push(review)
  }
  return arrivals
}
