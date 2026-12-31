import { Refused } from "@easter-review-desk/http-contract/reviews/responses"
import { Effect } from "effect"
import { HttpApiBuilder, HttpApiError } from "effect/http-api"
import { decide } from "@easter-review-desk/review-operations/review-operations"
import { lifecycleApi } from "./api.ts"

export const decideHandler = HttpApiBuilder.handler(lifecycleApi, "reviews", "decide", ({ params, payload }) =>
  decide(params.reviewId, payload).pipe(Effect.catchTags({
    MissingReview: () => new HttpApiError.NotFound({}),
    LifecycleRefusal: ({ reason }) => new Refused({ reason }),
    SqlError: Effect.die,
  })))
