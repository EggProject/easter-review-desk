import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { ReviewNotFound } from "@easter-review-desk/http-contract/reviews/responses"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { readReview } from "@easter-review-desk/review-operations/review-operations"

const api = HttpApi.make("review-desk").add(ReviewsGroup)

export const reviewSnapshotHandler = HttpApiBuilder.handler(api, "reviews", "snapshot", ({ params }) =>
  readReview(params.reviewId).pipe(Effect.catchTags({
    MissingReview: ({ reviewId }) => new ReviewNotFound({ reviewId, reason: "missing-review" }),
    BatchRefusal: Effect.die,
    SqlError: Effect.die,
  })))
