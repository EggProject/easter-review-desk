import { Effect } from "effect"
import type { TestClock } from "effect/testing"
import { HttpApi } from "effect/http-api"
import { EventsGroup } from "@easter-review-desk/http-contract/events/group"
import { MediaGroup } from "@easter-review-desk/http-contract/media/group"
import { QueriesGroup } from "@easter-review-desk/http-contract/queries/group"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"

export const queryApi = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, QueriesGroup, ReviewsGroup)

export function queryRequests(handler: (request: Request) => Promise<Response>, clock: TestClock.TestClock) {
  return {
    handler,
    request: Effect.fnUntraced(function* (path: string, init?: RequestInit, at?: number) {
      if (at !== undefined) yield* clock.setTime(at)
      return yield* Effect.promise(() => handler(new Request(new URL(path, "http://localhost").href, init)))
    }),
  }
}
