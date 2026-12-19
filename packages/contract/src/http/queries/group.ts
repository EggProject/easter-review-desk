import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api"
import { DecisionDetail, DecisionFilters, DecisionParams, DecisionResults, SessionReviews } from "./shapes.ts"

export const queriesPrefix = "/api"
export const queriesRoutes = Object.freeze({
  sessionReviews: `${queriesPrefix}/sessions/:sessionId/reviews`,
  searchDecisions: `${queriesPrefix}/decisions`,
  decisionDetail: `${queriesPrefix}/decisions/:decisionId`,
} as const)

export const QueriesGroup = HttpApiGroup.make("queries").add(
  HttpApiEndpoint.get("sessionReviews", queriesRoutes.sessionReviews, {
    params: Schema.Struct({ sessionId: Schema.NonEmptyString }),
    success: SessionReviews,
  }),
  HttpApiEndpoint.get("searchDecisions", queriesRoutes.searchDecisions, {
    query: DecisionFilters,
    error: HttpApiError.BadRequestNoContent,
    success: DecisionResults,
  }),
  HttpApiEndpoint.get("decisionDetail", queriesRoutes.decisionDetail, {
    params: DecisionParams,
    success: DecisionDetail,
    error: HttpApiError.NotFound,
  }),
)
