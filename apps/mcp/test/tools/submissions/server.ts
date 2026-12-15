import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { MediaGroup } from "@easter-review-desk-mcp/contract/http/media/group"
import { SubmissionsGroup } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { Arrival } from "../../../../server/src/events/arrival.ts"
import { LiveEvents } from "../../../../server/src/events/live.ts"
import { deskRoutes } from "../../../../server/src/http/desk-routes.ts"
import { eventHandlers } from "../../../../server/src/http/events/stream.ts"
import { mediaHandlers } from "../../../../server/src/http/media/handler.ts"
import { submissionHandlers } from "../../../../server/src/http/submissions/handlers.ts"
import { MediaFinalizer } from "../../../../server/src/storage/media.ts"
import { ImageService } from "../../../../server/src/media/images/service.ts"
import { openSubmissionStore } from "../../../../server/test/submissions/store.ts"
import { seedSubmissions } from "./seed.ts"

const api = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, SubmissionsGroup)

export function withSubmissionServer<A, E, R>(
  folder: string,
  seed: "controls" | "unassigned" | undefined,
  use: (address: string, fixtures: Effect.Success<ReturnType<typeof seedSubmissions>>) => Effect.Effect<A, E, R>,
) {
  return openSubmissionStore(folder, Effect.gen(function* () {
    const fixtures = seed === undefined ? [] : yield* seedSubmissions(folder, seed === "controls")
    const services = yield* Effect.context<FileSystem.FileSystem | SqlClient.SqlClient | MediaFinalizer | ImageService>()
    const live = yield* Layer.build(Layer.mergeAll(LiveEvents.layer, Arrival.layer))
    const application = deskRoutes(api).pipe(
      Layer.provide([eventHandlers, mediaHandlers(folder), submissionHandlers(folder)]),
      Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(Context.merge(live, services)))),
    )
    const web = yield* Effect.acquireRelease(
      Effect.sync(() => HttpRouter.toWebHandler(application, { disableLogger: true })),
      ({ dispose }) => Effect.promise(dispose),
    )
    yield* Effect.promise(web.ready)
    const server = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.serve({ hostname: "127.0.0.1", port: 0, idleTimeout: 0, fetch: (request) => web.handler(request) })),
      (running) => Effect.promise(() => running.stop(true)),
    )
    return yield* use(server.url.origin, fixtures)
  }))
}
