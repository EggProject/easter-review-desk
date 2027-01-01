import { config as settings, fixtureLogs } from "../../../src/settings.ts"
import { Clock, Context, Effect, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { SqlClient } from "effect/sql"
import { deskRoutes } from "@easter-review-desk/hyper-transport/http/desk-routes"
import { lifecycleApi } from "@easter-review-desk/hyper-transport/http/lifecycle/api"
import { commentHandler } from "@easter-review-desk/hyper-transport/http/lifecycle/comment"
import { decideHandler } from "@easter-review-desk/hyper-transport/http/lifecycle/decide"
import { withdrawHandler } from "@easter-review-desk/hyper-transport/http/lifecycle/withdraw"

const lifecycleHandlers = HttpApiBuilder.group(lifecycleApi, "reviews", (group) => group
  .handle("decide", decideHandler)
  .handle("comment", commentHandler)
  .handle("withdraw", withdrawHandler)
  .handle("snapshot", () => Effect.die("Unexpected snapshot call"))
  .handle("upload", () => Effect.die("Unexpected upload call"))
  .handle("saveMark", () => Effect.die("Unexpected saveMark call"))
  .handle("saveAnnotation", () => Effect.die("Unexpected saveAnnotation call"))
  .handle("editMark", () => Effect.die("Unexpected editMark call"))
  .handle("deleteMark", () => Effect.die("Unexpected deleteMark call"))
  .handle("setFrameResult", () => Effect.die("Unexpected setFrameResult call"))
  .handle("finishBatch", () => Effect.die("Unexpected finishBatch call")))

export const lifecycleRoutes = deskRoutes(lifecycleApi).pipe(Layer.provideMerge(lifecycleHandlers))

export const webLifecycle = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const requestContext = Context.make(Clock.Clock, yield* Clock.Clock)
  const routes = lifecycleRoutes.pipe(
    Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeed(SqlClient.SqlClient)(sql))),
  )
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(routes.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.promise(web.ready)
  return (reviewId: string, endpoint: "decisions" | "comments" | "withdrawal", payload: unknown,
    headers: NonNullable<RequestInit["headers"]> = { "content-type": "application/json" },
  ) => Effect.promise(() => web.handler(new Request(
    `http://localhost/api/reviews/${encodeURIComponent(reviewId)}/${endpoint}`,
    { method: "POST", headers, body: new Blob([JSON.stringify(payload)]) },
  ), requestContext))
})
