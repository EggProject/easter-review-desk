import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { Arrival } from "../../events/arrival.ts"

const api = HttpApi.make("review-desk").add(EventsGroup)

export const reportArrivalHandler = HttpApiBuilder.handler(api, "events", "reportArrival", ({ payload }) =>
  Effect.flatMap(Arrival, ({ report }) => report(payload)))
