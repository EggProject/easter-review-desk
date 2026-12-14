import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { MediaGroup } from "@easter-review-desk-mcp/contract/http/media/group"
import { SubmissionsGroup } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { LiveEvents } from "../../src/events/live.ts"
import { deskRoutes } from "../../src/http/desk-routes.ts"
import { eventHandlers } from "../../src/http/events/stream.ts"
import { mediaHandlers } from "../../src/http/media/handler.ts"
import { submissionHandlers } from "../../src/http/submissions/handlers.ts"
import { ImageService } from "../../src/media/images/service.ts"
import { MediaFinalizer } from "../../src/storage/media.ts"

const api = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, SubmissionsGroup)

export const openSubmissionHttp = Effect.fnUntraced(function* (
  folder: string, probe?: (request: Request) => Promise<Response> | Response,
) {
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | ImageService | MediaFinalizer
  >()
  const live = yield* Layer.build(LiveEvents.layer)
  const clock = yield* Clock.Clock
  const application = deskRoutes(api).pipe(
    Layer.provide([eventHandlers, mediaHandlers(folder), submissionHandlers(folder)]),
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(
      Context.merge(live, Context.add(services, Clock.Clock, clock)),
    ))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application, { disableLogger: true })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: "127.0.0.1", port: 0, idleTimeout: 0,
      fetch: (request) => new URL(request.url).pathname.startsWith("/probe/") && probe !== undefined
        ? probe(request)
        : web.handler(request),
    })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  return {
    url: server.url.origin,
    request: (path: string, init?: RequestInit) =>
      Effect.promise((signal) => fetch(new URL(path, server.url), { ...init, signal })),
  }
})
