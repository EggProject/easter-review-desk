import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api"
import { LiveEvent } from "./events.ts"

export const EventsGroup = HttpApiGroup.make("events").add(
  HttpApiEndpoint.get("stream", "/", { success: HttpApiSchema.StreamSse({ data: LiveEvent }) }),
).prefix("/api/events")
