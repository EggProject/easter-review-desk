import { config as settings, fixtureLogs } from "../../src/settings.ts"
import { expect, it } from "@effect/vitest"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { Effect, Layer, Record } from "effect"
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import type { HttpApiEndpoint } from "effect/http-api"
import { deskRoutes } from "@easter-review-desk/hyper-transport/http/desk-routes"

const { reviews, sessions, submissions, tasks } = ReviewDeskApi.groups
const api = HttpApi.make("review-desk").add(reviews, sessions, submissions, tasks)
type EndpointRoute = Pick<HttpApiEndpoint.Top, "method" | "path">
const endpoints = Object.values(api.groups).flatMap(({ endpoints }) => Object.values<EndpointRoute>(endpoints))
const writes = endpoints.filter(({ method, path }) =>
  (method === "POST" || method === "PATCH" || method === "DELETE") &&
  !(method === "POST" && path === reviews.endpoints.upload.path))

const urlFor = (path: string) => new URL(path.replace(/:\w+/g, "fixture"), "http://localhost").href

it.effect("returns 415 before handling any contract write with missing or non-JSON Content-Type and keeps GETs available", () =>
  Effect.gen(function* () {
    let handled = 0
    const handler = () => Effect.sync(() => {
      handled++
      return HttpServerResponse.empty({ status: 204 })
    })
    const routes = deskRoutes(api).pipe(Layer.provide([
      HttpApiBuilder.group(api, "reviews", (group) => group.handleAll(Record.map(reviews.endpoints, () => handler))),
      HttpApiBuilder.group(api, "sessions", (group) => group.handleAll(Record.map(sessions.endpoints, () => handler))),
      HttpApiBuilder.group(api, "submissions", (group) => group.handleAll(Record.map(submissions.endpoints, () => handler))),
      HttpApiBuilder.group(api, "tasks", (group) => group.handleAll(Record.map(tasks.endpoints, () => handler))),
      HttpServer.layerServices,
    ]))
    const web = yield* Effect.acquireRelease(
      Effect.sync(() => HttpRouter.toWebHandler(routes.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })),
      ({ dispose }) => Effect.promise(dispose),
    )
    yield* Effect.promise(web.ready)

    for (const { method, path } of writes) {
      for (const contentType of [undefined, "text/plain", "application/problem+json", "application/x-www-form-urlencoded", "multipart/form-data"]) {
        const headers = contentType === undefined ? undefined : { "content-type": contentType }
        const response = yield* Effect.promise(() => web.handler(new Request(urlFor(path), { method, headers })))
        expect(response.status, `${method} ${path} with Content-Type ${contentType ?? "(missing)"}`).toBe(415)
      }
    }
    expect(handled).toBe(0)

    for (const { path } of endpoints.filter(({ method }) => method === "GET")) {
      const response = yield* Effect.promise(() => web.handler(new Request(urlFor(path))))
      expect(response.status, `GET ${path} with Content-Type (missing)`).toBe(204)
    }
  }).pipe(Effect.scoped))
