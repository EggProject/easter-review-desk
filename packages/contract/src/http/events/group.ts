import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiError, HttpApiGroup, HttpApiSchema } from "effect/http-api"
import { ArrivalResult } from "../tasks/results.ts"
import { ReviewNotFoundResponse } from "../reviews/responses.ts"
import { ArrivalOutcome } from "./arrival.ts"
import { LiveEvent, RedirectTarget } from "./events.ts"

export const EventsGroup = HttpApiGroup.make("events").add(
  HttpApiEndpoint.get("stream", "/", { success: HttpApiSchema.StreamSse({ data: LiveEvent }) }),
  HttpApiEndpoint.post("reportArrival", "/arrival", {
    payload: ArrivalResult,
    error: HttpApiError.BadRequestNoContent,
    success: HttpApiSchema.NoContent,
  }),
  HttpApiEndpoint.get("getArrivalOutcome", "/arrival/:reviewId", {
    params: { reviewId: Schema.NonEmptyString },
    success: ArrivalOutcome,
    error: ReviewNotFoundResponse,
  }),
  HttpApiEndpoint.post("requestRedirect", "/redirect", {
    payload: RedirectTarget,
    success: HttpApiSchema.NoContent,
    error: ReviewNotFoundResponse,
  }),
).prefix("/api/events")
