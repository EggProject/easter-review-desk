import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { Effect, Stream } from "effect"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { LiveEvents } from "../../events/live.ts"
import { getArrivalOutcomeHandler } from "./outcome.ts"
import { requestRedirectHandler } from "./redirect.ts"
import { reportArrivalHandler } from "./report.ts"

const api = HttpApi.make("review-desk").add(EventsGroup)

export const eventHandlers = HttpApiBuilder.group(api, "events", (group) =>
  group
    .handle("reportArrival", reportArrivalHandler)
    .handle("getArrivalOutcome", getArrivalOutcomeHandler)
    .handle("requestRedirect", requestRedirectHandler)
    .handle("stream", () => Effect.gen(function* () {
      const { stream } = yield* LiveEvents
      const sql = yield* SqlClient.SqlClient
      return stream.pipe(Stream.provideService(SqlClient.SqlClient, sql))
    })))
