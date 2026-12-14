import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { DecisionFilters, DecisionResults, SessionReviews } from "./shapes.ts"

export const QueriesGroup = HttpApiGroup.make("queries").add(
  HttpApiEndpoint.get("sessionReviews", "/sessions/:sessionId/reviews", {
    params: Schema.Struct({ sessionId: Schema.NonEmptyString }),
    success: SessionReviews,
  }),
  HttpApiEndpoint.get("searchDecisions", "/decisions", {
    query: DecisionFilters,
    success: DecisionResults,
  }),
).prefix("/api")
