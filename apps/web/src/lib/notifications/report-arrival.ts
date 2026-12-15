import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import type { ArrivalResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import { Effect } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { HttpApi, HttpApiClient } from "effect/http-api"

const api = HttpApi.make("review-desk").add(EventsGroup)

const client = Effect.suspend(() => HttpApiClient.make(api, {
  baseUrl: window.location.origin,
  // The desk routes require a JSON content type even on writes without a payload.
  transformClient: HttpClient.mapRequest(HttpClientRequest.setHeader("content-type", "application/json")),
})).pipe(Effect.provide(FetchHttpClient.layer))

export function reportArrival(outcome: typeof ArrivalResult.Type): Promise<void> {
  return Effect.runPromise(client.pipe(
    Effect.flatMap(({ events }) => events.reportArrival({ payload: outcome })),
    Effect.asVoid,
  ))
}
