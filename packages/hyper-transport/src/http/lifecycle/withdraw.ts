import { Refused } from "@easter-review-desk/http-contract/reviews/responses"
import { Effect } from "effect"
import { HttpApiBuilder, HttpApiError } from "effect/http-api"
import { withdraw } from "@easter-review-desk/review-operations/review-operations"
import { lifecycleApi } from "./api.ts"

export const withdrawHandler = HttpApiBuilder.handler(lifecycleApi, "reviews", "withdraw", ({ params, payload }) =>
  withdraw(params.reviewId, payload.reason).pipe(Effect.catchTags({
    MissingReview: () => new HttpApiError.NotFound({}),
    LifecycleRefusal: ({ reason }) => new Refused({ reason }),
    SqlError: Effect.die,
  })))
