import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { ReviewNotFound } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { readReview } from "../../queries/review.ts"

const api = HttpApi.make("review-desk").add(ReviewsGroup)

export const reviewSnapshotHandler = HttpApiBuilder.handler(api, "reviews", "snapshot", ({ params }) =>
  readReview(params.reviewId).pipe(Effect.catchTags({
    MissingReview: ({ reviewId }) => new ReviewNotFound({ reviewId, reason: "missing-review" }),
    BatchRefusal: Effect.die,
    SqlError: Effect.die,
  })))
