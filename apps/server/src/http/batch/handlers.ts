import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiError } from "effect/http-api"
import { finishBatch } from "../../reviews/batch/finish.ts"
import { setFrameResult } from "../../reviews/batch/set-result.ts"

const api = HttpApi.make("review-desk").add(ReviewsGroup)
const notFound = () => new HttpApiError.NotFound()

export const setFrameResultHandler = HttpApiBuilder.handler(api, "reviews", "setFrameResult", ({ params, payload }) =>
  setFrameResult(params.reviewId, params.frameId, payload).pipe(Effect.catchTags({
    MissingReview: notFound,
    MissingFrame: notFound,
    BatchRefusal: ({ reason }) => new Refused({ reason }),
    SqlError: Effect.die,
  })))

export const finishBatchHandler = HttpApiBuilder.handler(api, "reviews", "finishBatch", ({ params }) =>
  finishBatch(params.reviewId).pipe(Effect.catchTags({
    MissingReview: notFound,
    BatchRefusal: ({ reason }) => new Refused({ reason }),
    SqlError: Effect.die,
  })))
