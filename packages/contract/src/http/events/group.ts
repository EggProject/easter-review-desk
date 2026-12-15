import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api"
import { ArrivalResult } from "../tasks/results.ts"
import { LiveEvent } from "./events.ts"

export const EventsGroup = HttpApiGroup.make("events").add(
  HttpApiEndpoint.get("stream", "/", { success: HttpApiSchema.StreamSse({ data: LiveEvent }) }),
  HttpApiEndpoint.post("reportArrival", "/arrival", {
    payload: ArrivalResult,
    success: HttpApiSchema.NoContent,
  }),
).prefix("/api/events")
