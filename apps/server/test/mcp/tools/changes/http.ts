import { changesApi } from "@easter-review-desk/test-fixtures/server/mcp/tools/changes/http"
import { queryRequests } from "@easter-review-desk/test-fixtures/server/queries/http"
import { config } from "../../../../src/config.ts"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { Arrival } from "../../../../src/events/arrival.ts"
import { LiveEvents } from "../../../../src/events/live.ts"
import { deskRoutes } from "../../../../src/http/desk-routes.ts"
import { postCommitHandlers } from "../../../../src/http/events/post-commit.ts"
import { eventHandlers } from "../../../../src/http/events/stream.ts"
import { mediaHandlers } from "../../../../src/http/media/handler.ts"
import { queryHandlers } from "../../../../src/http/queries/search-and-list.ts"
import type { ImageService } from "../../../../src/media/images/service.ts"
import type { IntakeFolder } from "../../../../src/reviews/intake/save.ts"
import type { MediaFinalizer } from "../../../../src/storage/media.ts"

export const openChangesHttp = Effect.fnUntraced(function* (folder: string) {
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer
  >()
  const clock = yield* TestClock.make()
  const live = yield* Layer.build(Layer.mergeAll(LiveEvents.layer, Arrival.layer))
  const application = deskRoutes(changesApi).pipe(
    Layer.provide([eventHandlers, postCommitHandlers, queryHandlers, mediaHandlers(folder)]),
    Layer.provideMerge(Layer.mergeAll(
      HttpServer.layerServices,
      Layer.succeedContext(Context.merge(live, Context.add(services, Clock.Clock, clock))),
    )),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application, { disableLogger: config.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return queryRequests(web.handler, clock)
})

export type QueryRequest = Effect.Success<ReturnType<typeof openChangesHttp>>["request"]
