import { frameBindingPath } from "@easter-review-desk-mcp/contract/frame/messages"
import { Clock, Context, Effect, Layer, Schema } from "effect"
import { HttpRouter } from "effect/http"
import { migrate } from "../storage/migrator.ts"
import type { ServerConfig } from "./config.ts"
import { migrations } from "./migrations.ts"
import { ConflictingAuthority, requestTrust } from "./request-trust.ts"
import { routes } from "./routes.ts"
import { services } from "./services.ts"
import { loadStatic } from "./static.ts"

class ListenerBindingFailed extends Schema.TaggedError<ListenerBindingFailed>()("ListenerBindingFailed", {
  host: Schema.String,
  port: Schema.Int,
  cause: Schema.Defect(),
}) {}

class RouterInitializationFailed extends Schema.TaggedError<RouterInitializationFailed>()("RouterInitializationFailed", {
  cause: Schema.Defect(),
}) {}

export const serve = (config: ServerConfig, observe?: (request: Request) => void) => Effect.scoped(Effect.gen(function* () {
  const staticResponse = yield* loadStatic()
  const context = yield* Layer.build(services(config.dataFolder))
  yield* migrate(migrations).pipe(Effect.provideContext(context))
  const clock = yield* Clock.Clock

  const dispatch: { handle?: (request: Request, pathname: string) => Response | Promise<Response> } = {}
  const { server, trust } = yield* Effect.acquireRelease(
    Effect.try({
      try: () => {
        const server = Bun.serve({
          hostname: config.host,
          port: config.port,
          idleTimeout: 0,
          // Bun otherwise rejects archives before the streaming multipart parser can read them.
          maxRequestBodySize: Number.MAX_SAFE_INTEGER,
          fetch: (request): Response | Promise<Response> => {
            if (trust instanceof ConflictingAuthority) return new Response(null, { status: 503 })
            const pathname = trust.check(request)
            if (pathname instanceof Response) return pathname
            return dispatch.handle?.(request, pathname) ?? new Response(null, { status: 503 })
          },
        })
        const trust = requestTrust(config, Number(server.url.port || "80"))
        return { server, trust }
      },
      catch: (cause) => new ListenerBindingFailed({ host: config.host, port: config.port, cause }),
    }),
    ({ server }) => Effect.promise(() => server.stop(true)),
  )
  if (trust instanceof ConflictingAuthority) return yield* trust

  const routerFailure = (cause: unknown) => new RouterInitializationFailed({ cause })
  const web = yield* Effect.acquireRelease(
    Effect.try({
      try: () => HttpRouter.toWebHandler(routes(config.dataFolder, trust.desk).pipe(
        Layer.provideMerge(Layer.succeedContext(Context.add(context, Clock.Clock, clock))),
      )),
      catch: routerFailure,
    }),
    ({ dispose }) => Effect.promise(dispose),
  )
  yield* Effect.tryPromise({
    try: web.ready,
    catch: routerFailure,
  })

  dispatch.handle = (request, pathname) => {
    observe?.(request)
    return pathname.startsWith("/api/") || pathname.startsWith("/html/") || pathname === frameBindingPath
      ? web.handler(request)
      : staticResponse(request.method, pathname)
  }
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin })) })
  return yield* Effect.never
}))
