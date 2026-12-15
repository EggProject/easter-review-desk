import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import type { ArrivalResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import { Effect } from "effect"
import { FetchHttpClient, HttpClientError } from "effect/http"
import { HttpApi, HttpApiClient } from "effect/http-api"

const api = HttpApi.make("review-desk").add(EventsGroup)

const client = Effect.suspend(() => HttpApiClient.make(api, {
  baseUrl: window.location.origin,
})).pipe(Effect.provide(FetchHttpClient.layer))

export function reportArrival(outcome: typeof ArrivalResult.Type): Promise<void> {
  return Effect.runPromise(client.pipe(
    Effect.flatMap(({ events }) => events.reportArrival({ payload: outcome })),
    Effect.catch(Effect.fnUntraced(function* (error) {
      if (!HttpClientError.isHttpClientError(error) || !error.response) return yield* Effect.fail(error)
      const message = yield* error.response.text
      return yield* Effect.fail(message.trim() ? new Error(message) : error)
    })),
    Effect.asVoid,
  ))
}
