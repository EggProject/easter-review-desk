import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { serializeOpenApi } from "@easter-review-desk/http-contract/openapi/serialize"
import { collectOperations, server } from "@easter-review-desk/hyper-transport/server"
import { OpenApi } from "effect/http-api"
import { config as settings } from "../../src/settings.ts"
import { frameBindingPath } from "@easter-review-desk/frame-messages/frame-messages"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import { routes, routeServices } from "../../src/runtime/routes.ts"
import { services } from "../../src/runtime/services.ts"
import { testStore } from "../storage/test-store.ts"
import { json } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { openProcess } from "./process.ts"

const paths = Schema.Struct({
  paths: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Unknown)),
})

const observe = (router: HttpRouter.HttpRouter, registered: string[], prefix = ""): HttpRouter.HttpRouter => {
  const record = (method: string, route: string) => {
    const path = (prefix === "" ? route : HttpRouter.prefixPath(route, prefix))
      .replace(/:([^/]+)/g, "{$1}").replace(/\/$/, "")
    registered.push(`${method} ${path}`)
  }
  return {
    ...router,
    add: (method, path, handler, options) => router.add(method, path, handler, options).pipe(
      Effect.tap(() => Effect.sync(() => { record(method, path) })),
    ),
    addAll: (entries) => router.addAll(entries).pipe(Effect.tap(() => Effect.sync(() => {
      for (const entry of entries) record(entry.method, entry.path)
    }))),
    prefixed: (path) => observe(router.prefixed(path), registered, prefix === "" ? path : HttpRouter.prefixPath(path, prefix)),
  }
}

const registrations = Effect.fnUntraced(function* (
  folder: string, url: URL, extra: Layer.Layer<never, never, HttpRouter.HttpRouter>,
) {
  const registered: string[] = []
  const observer = Layer.effect(HttpRouter.HttpRouter, Effect.map(HttpRouter.make, (router) => observe(router, registered)))
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(Layer.merge(routes(folder, url), extra).pipe(
      Layer.provideMerge(Layer.mergeAll(observer, services(folder, testStore(folder)))),
    ))),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  for (const separate of ["GET /html/{reviewId}/{round}/*", `POST ${frameBindingPath}`]) {
    const index = registered.indexOf(separate)
    expect(index, separate).toBeGreaterThanOrEqual(0)
    registered.splice(index, 1)
  }
  return registered.sort()
})

const noContent = Effect.succeed(HttpServerResponse.empty())
const extraRoutes = Layer.mergeAll(
  Layer.effectDiscard(Effect.flatMap(HttpRouter.HttpRouter, (router) =>
    router.add("GET", "/undeclared-add", noContent))),
  Layer.effectDiscard(Effect.flatMap(HttpRouter.HttpRouter, (router) =>
    router.addAll([HttpRouter.route("GET", "/undeclared-add-all", noContent)]))),
  Layer.effectDiscard(Effect.flatMap(HttpRouter.HttpRouter, (router) =>
    router.prefixed("/api").prefixed("/extra").add("GET", "/undeclared", noContent))),
  Layer.effectDiscard(Effect.flatMap(HttpRouter.HttpRouter, (router) =>
    router.prefixed("/extra").addAll([HttpRouter.route("GET", "/undeclared", noContent)]))),
)

it.live("matches the real API registrations to the served OpenAPI method and path pairs", () =>
  Effect.scoped(Effect.gen(function* () {
    const { request, url } = yield* openProcess(yield* tempFolder)
    const response = yield* request(settings.static.documentPath)
    expect(response.status).toBe(200)
    const served = yield* json(response)
    expect(served).toStrictEqual(JSON.parse(serializeOpenApi(OpenApi.fromApi(ReviewDeskApi))))
    const document = Schema.decodeUnknownSync(paths)(served)
    const expected = Object.entries(document.paths).flatMap(([path, operations]) =>
      Object.keys(operations).map((method) => `${method.toUpperCase()} ${path}`))
    const folder = yield* tempFolder
    const registered = yield* Effect.scoped(registrations(folder, url, Layer.empty))
    expect(registered).toStrictEqual(expected.sort())
    const environment = Layer.succeedContext(yield* Layer.build(routeServices.pipe(
      Layer.provideMerge(services(folder, testStore(folder))),
    )))
    const handlers = yield* collectOperations(routes(folder, url).pipe(Layer.provide(environment)))
    const hyper = yield* server(environment, handlers, settings.maxRequestBytes, () => Effect.succeed("desk" as const), true)
    const actual = hyper.routes.map(({ method, path }) => method + " " + path.replace(/:([^/]+)/g, "{$1}"))
    expect(actual.sort()).toStrictEqual([...expected, "GET /html/{reviewId}/{round}/*", "POST " + frameBindingPath].sort())
    expect(registered).toContain("POST /api/sessions")
    expect(registered).toContain("GET /api/sessions/{sessionId}")
    expect(registered).toContain("GET /api/sessions/{sessionId}/reviews")
    const undeclared = ["GET /undeclared-add", "GET /undeclared-add-all", "GET /api/extra/undeclared", "GET /extra/undeclared"]
    const observed = yield* Effect.scoped(registrations(folder, url, extraRoutes))
    expect(observed).not.toStrictEqual(expected)
    expect(observed).toStrictEqual([...expected, ...undeclared].sort())
  })))
