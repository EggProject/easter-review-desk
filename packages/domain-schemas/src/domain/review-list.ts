import { Schema } from "effect"
import { ReviewStatus } from "./review.ts"

export const ReviewList = Schema.Struct({
  reviews: Schema.Array(Schema.Struct({ id: Schema.String, status: ReviewStatus })),
})
