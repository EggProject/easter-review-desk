import { DateTime, Effect, Option } from "effect"
import type { TestClock } from "effect/testing"
import { fixturePreferences } from "../../browser/fixture-preferences.ts"
import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { frameBindingPath, htmlPrefix } from "@easter-review-desk/frame-messages/frame-messages"
import { queriesPrefix } from "@easter-review-desk/http-contract/queries/group"

type Listener = { handler: (request: Request) => Promise<Response> }

export function routeFixture(
  clock: TestClock.TestClock, web: Listener, html: Listener,
  staticResponse: (method: string, path: string, headers: Headers) => Response,
) {
  const preferences = fixturePreferences()
  return async (request: Request) => {
    const url = new URL(request.url)
    if (url.pathname === preferencesPath) return preferences(request)
    const clockHeader = request.headers.get("x-test-clock")
    if (clockHeader !== null) {
      const parsed = DateTime.make(clockHeader)
      if (Option.isNone(parsed)) return new Response(null, { status: 400 })
      await Effect.runPromise(clock.setTime(DateTime.toEpochMillis(parsed.value)))
    }
    if (url.pathname === "/fixture/clock") return new Response(null, { status: 204 })
    if (url.pathname.startsWith(`${queriesPrefix}/`)) return web.handler(request)
    if (url.pathname.startsWith(htmlPrefix) || url.pathname === frameBindingPath) {
      return html.handler(request)
    }
    return staticResponse(request.method, url.pathname, request.headers)
  }
}
