import { config } from "../../../../src/config.ts"
import { EventsGroup } from "@easter-review-desk/contract/http/events/group"
import { MediaGroup } from "@easter-review-desk/contract/http/media/group"
import { QueriesGroup } from "@easter-review-desk/contract/http/queries/group"
import { ReviewsGroup } from "@easter-review-desk/contract/http/reviews/group"
import { Clock, Context, Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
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
import { migrate } from "../../../../src/storage/migrator.ts"
import { submissionsMigration } from "../../../../src/submissions/migrations/submissions.ts"
import { tasksMigration } from "../../../../src/tasks/migrations/tasks.ts"

const api = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, QueriesGroup, ReviewsGroup)

export const openChangesHttp = Effect.fnUntraced(function* (folder: string) {
  yield* migrate([tasksMigration, submissionsMigration])
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer
  >()
  const clock = yield* TestClock.make()
  const live = yield* Layer.build(Layer.mergeAll(LiveEvents.layer, Arrival.layer))
  const application = deskRoutes(api).pipe(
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
  return {
    handler: web.handler,
    request: Effect.fnUntraced(function* (path: string, init?: RequestInit, at?: number) {
      if (at !== undefined) yield* clock.setTime(at)
      return yield* Effect.promise(() => web.handler(new Request(new URL(path, "http://localhost").href, init)))
    }),
  }
})

export type QueryRequest = Effect.Success<ReturnType<typeof openChangesHttp>>["request"]
