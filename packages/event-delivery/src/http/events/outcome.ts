import { EventsGroup } from "@easter-review-desk/http-contract/events/group"
import { ReviewNotFound } from "@easter-review-desk/http-contract/reviews/responses"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { Arrival, disconnectedArrival } from "../../events/arrival.ts"
import { readReview } from "@easter-review-desk/review-operations/review-operations"

const api = HttpApi.make("review-desk").add(EventsGroup)

export const getArrivalOutcomeHandler = HttpApiBuilder.handler(api, "events", "getArrivalOutcome", ({ params: { reviewId } }) =>
  Effect.gen(function* () {
    const arrival = yield* Arrival
    const outcome = yield* arrival.wait(reviewId)
    if (outcome !== undefined) return outcome
    return yield* readReview(reviewId).pipe(
      Effect.as(disconnectedArrival(reviewId)),
      Effect.catchTags({
        MissingReview: () => new ReviewNotFound({ reviewId, reason: "missing-review" }),
        BatchRefusal: Effect.die,
        SqlError: Effect.die,
      }),
    )
  }))
