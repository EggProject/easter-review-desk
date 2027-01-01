import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { SubmissionPrincipal } from "@easter-review-desk/identity/principal"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { config as settings, fixtureLogs } from "../../src/settings.ts"
import { EventsGroup } from "@easter-review-desk/http-contract/events/group"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"
import { SubmissionsGroup } from "@easter-review-desk/http-contract/submissions/group"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { deskRoutes } from "@easter-review-desk/hyper-transport/http/desk-routes"
import { postCommitHandlers } from "@easter-review-desk/hyper-transport/http/reviews"
import { eventHandlers } from "@easter-review-desk/event-delivery/event-delivery"
import { submissionHandlers } from "@easter-review-desk/hyper-transport/http/submissions/handlers"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { MediaFinalizer } from "@easter-review-desk/storage/media"

const api = HttpApi.make("review-desk").add(EventsGroup, ReviewsGroup, SubmissionsGroup)

type EventProbe = (request: Request, arrival: Arrival["Service"], forward: (request: Request, principal?: "desk" | "extension") => Promise<Response>) => Effect.Effect<Response> | undefined

export const makeEventHttp = Effect.fnUntraced(function* (probe?: EventProbe) {
  const routes = deskRoutes(api).pipe(Layer.provide([
    eventHandlers, postCommitHandlers, submissionHandlers(yield* IntakeFolder, SubmissionPrincipal),
  ]))
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
  >()
  const live = yield* Layer.build(Layer.mergeAll(LiveEvents.layer, Arrival.layer))
  const arrival = Context.get(live, Arrival)
  const clock = yield* Clock.Clock
  const application = routes.pipe(
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(
      Context.merge(live, Context.add(services, Clock.Clock, clock)),
    ))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  const forward = (request: Request, principal: "desk" | "extension" = "desk") =>
    web.handler(request, Context.make(SubmissionPrincipal, principal))
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: kit.fixtures.host, port: kit.fixtures.port, idleTimeout: settings.idleSeconds,
      fetch: (request) => {
        const response = probe?.(request, arrival, forward)
        return response === undefined ? forward(request) : Effect.runPromise(response, { signal: request.signal })
      },
    })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  return {
    arrival,
    events: Context.get(live, LiveEvents),
    url: server.url.origin,
    request: (path: string, init?: RequestInit) =>
      Effect.promise((signal) => fetch(new URL(path, server.url), { ...init, signal })),
  }
})

export const openEventHttp = makeEventHttp()
