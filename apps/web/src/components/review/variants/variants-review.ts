import type { Review } from "@easter-review-desk/review-state/lib/types"

export type VariantsReview = Extract<Review, { kind: "variants" }>
