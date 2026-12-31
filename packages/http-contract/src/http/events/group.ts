import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiError, HttpApiGroup, HttpApiSchema } from "effect/http-api"
import { ArrivalResult } from "../tasks/results.ts"
import { ReviewNotFoundResponse } from "../reviews/responses.ts"
import { ArrivalOutcome } from "./arrival.ts"
import { LiveEvent } from "./events.ts"

export const eventsPrefix = "/api/events"
export const eventsRoutes = Object.freeze({
  stream: eventsPrefix,
  reportArrival: `${eventsPrefix}/arrival`,
  getArrivalOutcome: `${eventsPrefix}/arrival/:reviewId`,
} as const)

export const EventsGroup = HttpApiGroup.make("events").add(
  HttpApiEndpoint.get("stream", eventsRoutes.stream, { success: HttpApiSchema.StreamSse({ data: LiveEvent }) }),
  HttpApiEndpoint.post("reportArrival", eventsRoutes.reportArrival, {
    payload: ArrivalResult,
    error: HttpApiError.BadRequestNoContent,
    success: HttpApiSchema.NoContent,
  }),
  HttpApiEndpoint.get("getArrivalOutcome", eventsRoutes.getArrivalOutcome, {
    params: { reviewId: Schema.NonEmptyString },
    success: ArrivalOutcome,
    error: ReviewNotFoundResponse,
  }),
)
