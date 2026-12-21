import { config as kit } from "@easter-review-desk/test-kit/config"
import { config as settings, fixtureLogs } from "../../src/config.ts"
import { EventsGroup } from "@easter-review-desk/contract/http/events/group"
import { ReviewsGroup } from "@easter-review-desk/contract/http/reviews/group"
import { SubmissionsGroup } from "@easter-review-desk/contract/http/submissions/group"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { Arrival } from "../../src/events/arrival.ts"
import { LiveEvents } from "../../src/events/live.ts"
import { deskRoutes } from "../../src/http/desk-routes.ts"
import { postCommitHandlers } from "../../src/http/events/post-commit.ts"
import { eventHandlers } from "../../src/http/events/stream.ts"
import { submissionHandlers } from "../../src/http/submissions/handlers.ts"
import { ImageService } from "../../src/media/images/service.ts"
import { IntakeFolder } from "../../src/reviews/intake/save.ts"
import { MediaFinalizer } from "../../src/storage/media.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { submissionsMigration } from "../../src/submissions/migrations/submissions.ts"
import { tasksMigration } from "../../src/tasks/migrations/tasks.ts"

const api = HttpApi.make("review-desk").add(EventsGroup, ReviewsGroup, SubmissionsGroup)

type EventProbe = (request: Request, arrival: Arrival["Service"], forward: (request: Request) => Promise<Response>) => Effect.Effect<Response> | undefined

export const makeEventHttp = Effect.fnUntraced(function* (probe?: EventProbe) {
  yield* migrate([tasksMigration, submissionsMigration])
  const routes = deskRoutes(api).pipe(Layer.provide([
    eventHandlers, postCommitHandlers, submissionHandlers(yield* IntakeFolder),
  ]))
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer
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
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: kit.fixtures.host, port: kit.fixtures.port, idleTimeout: settings.idleSeconds,
      fetch: (request) => {
        const response = probe?.(request, arrival, web.handler)
        return response === undefined ? web.handler(request) : Effect.runPromise(response, { signal: request.signal })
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
