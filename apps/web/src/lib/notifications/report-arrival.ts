import { EventsGroup } from "@easter-review-desk/contract/http/events/group"
import type { ArrivalResult } from "@easter-review-desk/contract/http/tasks/results"
import { ResponseError } from "@/lib/response-error"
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
    Effect.mapError(error => HttpClientError.isHttpClientError(error) && error.response
      ? new ResponseError({ _tag: "RequestFailed", status: error.response.status })
      : error),
    Effect.asVoid,
  ))
}
