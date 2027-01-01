import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { annotateReview } from "@easter-review-desk/hyper-transport/mcp/tools/review-annotate/annotate"
import { apiRoutes } from "@easter-review-desk/hyper-transport/routes"
import { collectOperations, server } from "@easter-review-desk/hyper-transport/server"
import { ReviewWrites } from "@easter-review-desk/hyper-transport/services"
import type { ImageService } from "@easter-review-desk/review-operations/images"
import type { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import type { MediaFinalizer } from "@easter-review-desk/storage/media"
import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { expect } from "@effect/vitest"
import { Context, Deferred, Effect, Fiber, type FileSystem, Layer } from "effect"
import { BunHttpServer } from "@effect/platform-bun"
import { SqlClient } from "effect/sql"
import { config } from "../../src/settings.ts"
import { inBatchStore } from "../reviews/batch/store.ts"

export const orderedWrites = (rollback: boolean) => inBatchStore((folder) => Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const entered = yield* Deferred.make<undefined>()
  const release = yield* Deferred.make<undefined>()
  const waiting = yield* Deferred.make<undefined>()
  const acquired = yield* Deferred.make<undefined>()
  const services = yield* Effect.context<
    FileSystem.FileSystem | SqlClient.SqlClient | IntakeFolder | ImageService | MediaFinalizer | StorageSettings
  >()
  const dependencies = yield* Layer.build(Layer.mergeAll(BunHttpServer.layerHttpServices, Arrival.layer, LiveEvents.layer))
  const live = Context.get(dependencies, LiveEvents)
  const environment = Layer.succeedContext(Context.merge(services, dependencies))
  const failing = LiveEvents.of({
    ...live,
    commit: (write, event) => live.commit(sql.withTransaction(write.pipe(
      Effect.andThen(Effect.die(new Error("Roll back the completed write"))),
    )).pipe(Effect.orDie), event),
  })
  const seen = new Set<string>()
  const controlled = Layer.effect(ReviewWrites, Effect.map(ReviewWrites, ({ run }) => ReviewWrites.of({
    run: (id, write) => {
      if (id === undefined || (seen.size > 0 && !seen.has(id))) return run(id, write)
      if (seen.has(id)) return Deferred.succeed(waiting, undefined).pipe(
        Effect.andThen(run(id, Deferred.succeed(acquired, undefined).pipe(Effect.andThen(write)))),
      )
      seen.add(id)
      return run(id, Deferred.succeed(entered, undefined).pipe(
        Effect.andThen(Deferred.await(release)),
        Effect.andThen(rollback ? Effect.provideService(write, LiveEvents, failing) : write),
      ))
    },
  }))).pipe(Layer.provide(ReviewWrites.layer))
  const routes = yield* collectOperations(apiRoutes(folder, controlled).pipe(Layer.provide(environment)))
  const application = yield* server(environment, routes, config.maxRequestBytes, () => Effect.succeed("desk" as const), true)
  const listener = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: config.listener.host, port: 0, fetch: application.fetch })),
    (bound) => Effect.promise(() => bound.stop(true)),
  )
  const send = (path: string, init?: RequestInit) => fetch(new URL(path, listener.url), init)
  const request = (path: string, init?: RequestInit) => Effect.promise((signal) => send(path, { ...init, signal }))
  const comment = (id: string, text: string) => request("/api/reviews/" + id + "/comments", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ author: "user", text }),
  })
  const { reviewId } = yield* upload(request, form(textItem), "shared")
  const other = yield* upload(request, form({ ...textItem, title: "Independent" }), "other")
  const writing = yield* Effect.forkChild(comment(reviewId, "first"))
  yield* Deferred.await(entered)
  const annotation = yield* Effect.forkChild(Effect.promise(() => annotateReview(send, {
    review_id: reviewId, comment: "second",
  })))
  yield* Deferred.await(waiting)
  expect((yield* comment(other.reviewId, "third")).status).toBe(200)
  expect(yield* Deferred.isDone(acquired)).toBe(false)
  expect(yield* sql`SELECT review_id, text FROM review_comment`).toStrictEqual([{ review_id: other.reviewId, text: "third" }])
  yield* Deferred.succeed(release, undefined)
  expect((yield* Fiber.join(writing)).status).toBe(rollback ? 500 : 200)
  expect((yield* Fiber.join(annotation)).content).toHaveLength(1)
  expect(yield* Deferred.isDone(acquired)).toBe(true)
  expect(yield* sql`SELECT n, text FROM review_comment WHERE review_id = ${reviewId} ORDER BY n`)
    .toStrictEqual(rollback ? [{ n: 1, text: "second" }] : [{ n: 1, text: "first" }, { n: 2, text: "second" }])
}))
