import { QueriesGroup } from "@easter-review-desk/http-contract/queries/group"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiError } from "effect/http-api"
import { readDecisionDetail, readSessionReviews, searchDecisions } from "@easter-review-desk/review-operations/review-operations"

const api = HttpApi.make("review-desk").add(QueriesGroup)

export const queryHandlers = HttpApiBuilder.group(api, "queries", (handlers) => handlers
  .handle("sessionReviews", ({ params }) => readSessionReviews(params.sessionId).pipe(Effect.orDie))
  .handle("searchDecisions", ({ query }) => searchDecisions(query).pipe(Effect.orDie))
  .handle("decisionDetail", ({ params }) => readDecisionDetail(params.decisionId).pipe(
    Effect.orDie,
    Effect.flatMap((detail) => detail === undefined ? Effect.fail(new HttpApiError.NotFound()) : Effect.succeed(detail)),
  )))
