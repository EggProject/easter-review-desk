import { decodeConfig } from "@easter-review-desk/hyper-transport/config"
import { serverData } from "../../../../scripts/browser/server-settings.mts"
import type { StorageSettings } from "@easter-review-desk/storage/settings"
import { staticRoutes } from "../../../../scripts/browser/assets.ts"
import { reviewsPrefix } from "@easter-review-desk/http-contract/reviews/group"
import { options } from "./config.ts"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { Effect, FileSystem, Layer, Schema } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { SqlClient } from "effect/sql"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { htmlRoutes } from "@easter-review-desk/hyper-transport/http/html/routes"
import { openQueryHttp } from "../../../../apps/server/test/queries/http.ts"
import { inBatchStore } from "../../../../apps/server/test/reviews/batch/store.ts"
import { uploadBundle } from "../html-viewer/serve.ts"
import { CART_VARIANTS, cartVariantsMeta, variantBundleFiles } from "./samples.ts"

const serverSettings = decodeConfig(serverData)

// The cart variants on a desk whose store keeps marks, so an own mark can be saved, rewritten and deleted.
const stop = new AbortController()
const decodeReview = Schema.decodeUnknownSync(Schema.toCodecJson(SnapshotResponse))
process.once("SIGTERM", () => { stop.abort() })
process.once("SIGINT", () => { stop.abort() })

const program = inBatchStore((folder) => Effect.gen(function* () {
  const api = yield* openQueryHttp
  const routes: Bun.Serve.Routes<undefined, string> = {}
  const desk = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: shared.fixtures.host, port: shared.fixtures.port, fetch: (request) => api.handler(request) })),
    (server) => Effect.promise(() => server.stop(true)),
  )
  const services = yield* Effect.context<FileSystem.FileSystem | SqlClient.SqlClient | StorageSettings>()
  const htmlWeb = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(htmlRoutes(serverSettings, folder, desk.url).pipe(
      Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(services))),
    ), { disableLogger: options.disableLogger })),
    (web) => Effect.promise(web.dispose),
  )
  const html = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: shared.fixtures.host, port: 0, fetch: (request) => htmlWeb.handler(request) })),
    (server) => Effect.promise(() => server.stop(true)),
  )
  const htmlOrigin = html.url.origin
  const { reviewId } = yield* Effect.promise(() => uploadBundle(
    desk.url.origin, "cart-variants", CART_VARIANTS.flatMap(variantBundleFiles), cartVariantsMeta,
  ))
  Object.assign(routes, staticRoutes("html-mark-capture", htmlOrigin))
  routes["/fixture/review/:id"] = { GET: async (request) => {
    const response = await api.handler(new Request(new URL(request.url.replace("/fixture/review/", `${reviewsPrefix}/`))))
    if (!response.ok) return response
    return Response.json(decodeReview(await response.json()))
  } }
  desk.reload({ routes, fetch: (request) => api.handler(request) })
  console.log(JSON.stringify({ origin: desk.url.origin, reviewId }))
  return yield* Effect.never
}))

await Effect.runPromise(program, { signal: stop.signal }).catch((error: unknown) => {
  if (!stop.signal.aborted) throw error
})
