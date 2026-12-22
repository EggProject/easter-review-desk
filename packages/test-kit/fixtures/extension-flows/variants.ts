import { samples } from "../review-flows/shell-navigation/uploads.ts"

// The input of the variants scene: the prototype's own sample review with its options in order, and the issues for the substitutions.
export async function variantsSample(key: string) {
  const { reviews, issues } = await samples()
  const review = reviews.find(({ id }) => id === key)
  if (review?.kind !== "variants") throw new Error(`Missing variants sample ${key}`)
  return { review, issues }
}

// The agent mark of the first option, which the product reveals in that option's card frame (#268).
export function revealedMark(review: Awaited<ReturnType<typeof variantsSample>>["review"]) {
  const optionId = review.options[0]?.id
  const mark = review.markers.find((marker) => marker.optionId === optionId && marker.anchor)
  if (!mark?.anchor) throw new Error("Missing anchored mark of the first option")
  return { id: mark.id, selector: mark.anchor.selector }
}
