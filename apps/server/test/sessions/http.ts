import { SessionsGroup } from "@easter-review-desk-mcp/contract/http/sessions/group"
import { Context, Effect, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { deskRoutes } from "../../src/http/desk-routes.ts"
import { sessionHandlers } from "../../src/http/sessions/handlers.ts"
import { sessionsMigration } from "../../src/sessions/migrations/sessions.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { taskUpdatedAtMigration } from "../../src/tasks/migrations/task-updated-at.ts"
import { openSubmissionHttp } from "../submissions/http.ts"
import { openSubmissionStore } from "../submissions/store.ts"
import { openReviewHttp } from "./reviews.ts"

const api = HttpApi.make("review-desk").add(SessionsGroup)

export const openSessionStore = <A, E, R>(folder: string, use: Effect.Effect<A, E, R>) =>
  openSubmissionStore(folder, migrate([taskUpdatedAtMigration, sessionsMigration]).pipe(Effect.andThen(use)))

export const openSessionHttp = Effect.fnUntraced(function* (
  folder: string,
  fixture?: (request: Request, address: URL) => Response | Promise<Response>,
) {
  const sql = yield* SqlClient.SqlClient
  const application = deskRoutes(api).pipe(
    Layer.provide(sessionHandlers),
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(Context.make(SqlClient.SqlClient, sql)))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(application, { disableLogger: true })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  const submissions = yield* openSubmissionHttp(folder)
  const reviews = yield* openReviewHttp(folder)
  const announcements: string[] = []
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      idleTimeout: 0,
      fetch: async (request, running) => {
        const path = new URL(request.url).pathname
        if (request.method === "POST" && (path === "/api/sessions" || path === "/api/sessions/")) {
          announcements.push(await request.clone().text())
        }
        if (path === "/api/sessions" || path.startsWith("/api/sessions/")) return web.handler(request)
        if (request.method === "GET" && path.startsWith("/api/reviews/")) return Effect.runPromise(reviews(path))
        if (path.startsWith("/api/")) return submissions.handler(request)
        return fixture?.(request, running.url) ?? new Response(null, { status: 404 })
      },
    })),
    (server) => Effect.promise(() => server.stop(true)),
  )
  return { server, announcements, reviews }
})
