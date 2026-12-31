import type { Screen, Snapshot } from "@easter-review-desk/review-state/lib/types"

export function initialScreenFromSearch(
  search: string,
  state: Pick<Snapshot, "reviews">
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
