import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api"
import { DecisionDetail, DecisionFilters, DecisionParams, DecisionResults, SessionReviews } from "./shapes.ts"

export const QueriesGroup = HttpApiGroup.make("queries").add(
  HttpApiEndpoint.get("sessionReviews", "/sessions/:sessionId/reviews", {
    params: Schema.Struct({ sessionId: Schema.NonEmptyString }),
    success: SessionReviews,
  }),
  HttpApiEndpoint.get("searchDecisions", "/decisions", {
    query: DecisionFilters,
    error: HttpApiError.BadRequestNoContent,
    success: DecisionResults,
  }),
  HttpApiEndpoint.get("decisionDetail", "/decisions/:decisionId", {
    params: DecisionParams,
    success: DecisionDetail,
    error: HttpApiError.NotFound,
  }),
).prefix("/api")
