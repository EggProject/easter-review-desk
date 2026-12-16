import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { Effect, FileSystem, Layer, Schema } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { SqlClient } from "effect/sql"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { htmlRoutes } from "../../../../apps/server/src/http/html/routes.ts"
import { openQueryHttp } from "../../../../apps/server/test/queries/http.ts"
import { inBatchStore } from "../../../../apps/server/test/reviews/batch/store.ts"
import { fileRoutes, webFolder } from "../html-viewer/serve.ts"
import { writeFixtureProject } from "../html-viewer/fixture-source.ts"
import { fixtureApp } from "./fixture-app.ts"
import { uploadBundles } from "./bundles.ts"

const stop = new AbortController()
const decodeReview = Schema.decodeUnknownSync(Schema.toCodecJson(SnapshotResponse))
process.once("SIGTERM", () => { stop.abort() })
process.once("SIGINT", () => { stop.abort() })

const program = inBatchStore((folder) => Effect.gen(function* () {
  const api = yield* openQueryHttp
  const routes: Bun.Serve.Routes<undefined, string> = {}
  const desk = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) => api.handler(request) })),
    (server) => Effect.promise(() => server.stop(true)),
  )
  const services = yield* Effect.context<FileSystem.FileSystem | SqlClient.SqlClient>()
  const htmlWeb = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(htmlRoutes(folder, desk.url).pipe(
      Layer.provideMerge(Layer.mergeAll(HttpServer.layerServices, Layer.succeedContext(services))),
    ), { disableLogger: true })),
    (web) => Effect.promise(web.dispose),
  )
  const html = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) => htmlWeb.handler(request) })),
    (server) => Effect.promise(() => server.stop(true)),
  )
  const htmlOrigin = html.url.origin
  const ids = yield* Effect.promise(() => uploadBundles(desk.url.origin))
  const project = join(folder, "browser")
  const output = yield* Effect.promise(() => writeFixtureProject(project, webFolder, fixtureApp(htmlOrigin), "Review Desk", { includeVideo: true }))
  execFileSync(process.execPath, [
    join(webFolder, "node_modules/vite/bin/vite.js"), "build", "--config",
    join(project, "vite.config.mts"), "--outDir", output, "--emptyOutDir", "--logLevel", "error",
  ], { cwd: webFolder, stdio: ["ignore", "ignore", 2] })
  Object.assign(routes, yield* Effect.promise(() => fileRoutes(join(output, "assets"), "/assets")))
  routes["/"] = { GET: () => new Response(Bun.file(join(output, "index.html"))) }
  routes["/fixture/review/:id"] = { GET: async (request) => {
    const response = await api.handler(new Request(new URL(request.url.replace("/fixture/review/", "/api/reviews/"))))
    if (!response.ok) return response
    return Response.json(decodeReview(await response.json()))
  } }
  desk.reload({ routes, fetch: (request) => api.handler(request) })
  console.log(JSON.stringify({ origin: desk.url.origin, htmlOrigin, ids }))
  return yield* Effect.never
}))

await Effect.runPromise(program, { signal: stop.signal }).catch((error: unknown) => {
  if (!stop.signal.aborted) throw error
})
