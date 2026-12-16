import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { ReviewNotFound } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { LiveEvents } from "../../events/live.ts"
import { readReview } from "../../queries/review.ts"

const api = HttpApi.make("review-desk").add(EventsGroup)

export const requestRedirectHandler = HttpApiBuilder.handler(api, "events", "requestRedirect", ({ payload }) =>
  Effect.gen(function* () {
    const { redirect } = yield* LiveEvents
    const target = "review_id" in payload
      ? yield* readReview(payload.review_id).pipe(
        Effect.map(({ title }) => ({ ...payload, title })),
        Effect.catchTags({
          MissingReview: ({ reviewId }) => new ReviewNotFound({ reviewId, reason: "missing-review" }),
          BatchRefusal: Effect.die,
          SqlError: Effect.die,
        }),
      )
      : payload
    yield* redirect({ kind: "redirect", target })
  }))
