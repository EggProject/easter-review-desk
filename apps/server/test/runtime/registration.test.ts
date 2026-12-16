import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { HttpRouter } from "effect/http"
import { apiRoutes } from "../../src/runtime/routes.ts"
import { services } from "../../src/runtime/services.ts"
import { json } from "../reviews/intake/requests.ts"
import { start } from "./process.ts"

const paths = Schema.Struct({
  paths: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Unknown)),
})

it.live("matches the real API registrations to the served OpenAPI method and path pairs", () =>
  Effect.scoped(Effect.gen(function* () {
    const request = yield* start(yield* tempFolder)
    const response = yield* request("/openapi.json")
    expect(response.status).toBe(200)
    const document = Schema.decodeUnknownSync(paths)(yield* json(response))
    const expected = Object.entries(document.paths).flatMap(([path, operations]) =>
      Object.keys(operations).map((method) => `${method.toUpperCase()} ${path}`))
    const registered: string[] = []
    const observe = Layer.effect(HttpRouter.HttpRouter, Effect.map(HttpRouter.make, (router) => ({
      ...router,
      addAll: (routes) => Effect.sync(() => {
        for (const route of routes) {
          const path = route.path.replace(/:([^/]+)/g, "{$1}").replace(/\/$/, "")
          registered.push(`${route.method} ${path}`)
        }
      }).pipe(Effect.andThen(router.addAll(routes))),
    })))
    const folder = yield* tempFolder
    const web = yield* Effect.acquireRelease(
      Effect.sync(() => HttpRouter.toWebHandler(apiRoutes(folder).pipe(
        Layer.provideMerge(Layer.mergeAll(observe, services(folder))),
      ))),
      ({ dispose }) => Effect.promise(dispose),
    )
    yield* Effect.promise(web.ready)
    expect(registered.sort()).toStrictEqual(expected.sort())
    expect(registered).toContain("POST /api/sessions")
    expect(registered).toContain("GET /api/sessions/{sessionId}")
  })))
