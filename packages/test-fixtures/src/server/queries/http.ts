import { Effect } from "effect"
import type { TestClock } from "effect/testing"

export function queryRequests(handler: (request: Request) => Promise<Response>, clock: TestClock.TestClock) {
  return {
    handler,
    request: Effect.fnUntraced(function* (path: string, init?: RequestInit, at?: number) {
      if (at !== undefined) yield* clock.setTime(at)
      return yield* Effect.promise(() => handler(new Request(new URL(path, "http://localhost").href, init)))
    }),
  }
}
