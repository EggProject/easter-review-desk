import type { Review } from "@/lib/types"

export type VariantsReview = Extract<Review, { kind: "variants" }>
