import { QueriesGroup } from "@easter-review-desk-mcp/contract/http/queries/group"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiError } from "effect/http-api"
import { readDecisionDetail } from "../../queries/decision-detail.ts"
import { searchDecisions } from "../../queries/search-decisions.ts"
import { readSessionReviews } from "../../queries/session-reviews.ts"

const api = HttpApi.make("review-desk").add(QueriesGroup)

export const queryHandlers = HttpApiBuilder.group(api, "queries", (handlers) => handlers
  .handle("sessionReviews", ({ params }) => readSessionReviews(params.sessionId).pipe(Effect.orDie))
  .handle("searchDecisions", ({ query }) => searchDecisions(query).pipe(Effect.orDie))
  .handle("decisionDetail", ({ params }) => readDecisionDetail(params.decisionId).pipe(
    Effect.orDie,
    Effect.flatMap((detail) => detail === undefined ? Effect.fail(new HttpApiError.NotFound()) : Effect.succeed(detail)),
  )))
