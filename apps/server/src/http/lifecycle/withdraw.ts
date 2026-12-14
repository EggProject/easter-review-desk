import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect } from "effect"
import { HttpApiBuilder, HttpApiError } from "effect/http-api"
import { withdraw } from "../../reviews/lifecycle/withdraw.ts"
import { lifecycleApi } from "./api.ts"

export const withdrawHandler = HttpApiBuilder.handler(lifecycleApi, "reviews", "withdraw", ({ params, payload }) =>
  withdraw(params.reviewId, payload.reason).pipe(Effect.catchTags({
    MissingReview: () => new HttpApiError.NotFound({}),
    LifecycleRefusal: ({ reason }) => new Refused({ reason }),
    SqlError: Effect.die,
  })))
