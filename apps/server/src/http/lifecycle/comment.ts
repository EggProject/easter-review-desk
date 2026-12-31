import { Effect } from "effect"
import { HttpApiBuilder, HttpApiError } from "effect/http-api"
import { comment } from "@easter-review-desk/review-operations/review-operations"
import { lifecycleApi } from "./api.ts"

export const commentHandler = HttpApiBuilder.handler(lifecycleApi, "reviews", "comment", ({ params, payload }) =>
  comment(params.reviewId, payload).pipe(Effect.catchTags({
    MissingReview: () => new HttpApiError.NotFound({}),
    SqlError: Effect.die,
  })))
