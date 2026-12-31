import { LiveEvents } from "../events/live.ts"
import { access } from "../auth/access.ts"
import { openIdentity } from "../auth/open.ts"
import { htmlPrefix, frameBindingPath } from "@easter-review-desk/frame-messages/frame-messages"
import { config as settings } from "../config.ts"
import { Clock, Context, Effect, Layer, Schema } from "effect"
import { HttpRouter } from "effect/http"
import { migrate } from "../storage/migrator.ts"
import { storeLayer } from "../storage/store.ts"
import type { ServerConfig } from "./config.ts"
import { migrations } from "./migrations.ts"
import { apiPrefix, ConflictingAuthority, type ListenerRole, requestTrust } from "./request-trust.ts"
import { RouteFactory } from "./routes.ts"
import { services } from "./services.ts"
import { loadStatic } from "./static.ts"

// Keep the transport ceiling separate from multipart upload policy.
export const transport = Object.freeze({
  idleTimeout: settings.idleSeconds,
  maxRequestBodySize: settings.maxRequestBytes,
})

class ListenerBindingFailed extends Schema.TaggedError<ListenerBindingFailed>()("ListenerBindingFailed", {
  host: Schema.String,
  port: Schema.Int,
  cause: Schema.Defect(),
}) {}

class RouterInitializationFailed extends Schema.TaggedError<RouterInitializationFailed>()("RouterInitializationFailed", {
  cause: Schema.Defect(),
}) {}

export const serve = (config: ServerConfig, observe?: (request: Request) => void) => Effect.scoped(Effect.gen(function* () {
  if (config.port !== 0) {
    const initial = requestTrust(config, config.port)
    if (initial instanceof ConflictingAuthority) return yield* initial
  }
  const staticResponse = yield* loadStatic(undefined, undefined, config.htmlOrigin ?? "")
  const context = yield* Layer.build(services(config.dataFolder, storeLayer(config.dataFolder, config.database)))
  yield* migrate(migrations).pipe(Effect.provideContext(context))
  const clock = yield* Clock.Clock

  const dispatch: {
    trust?: ReturnType<typeof requestTrust>
    handle?: (request: Request, pathname: string) => Response | Promise<Response>
  } = {}
  const listen = (port: number, role: ListenerRole) => Effect.acquireRelease(
    Effect.try({
      try: () => Bun.serve({
        hostname: config.host,
        port,
        ...transport,
        fetch: (request): Response | Promise<Response> => {
          const { trust } = dispatch
          if (trust === undefined || trust instanceof ConflictingAuthority) return new Response(null, { status: 503 })
          const pathname = trust.check(request, role)
          if (pathname instanceof Response) return pathname
          return dispatch.handle?.(request, pathname) ?? new Response(null, { status: 503 })
        },
      }),
      catch: (cause) => new ListenerBindingFailed({ host: config.host, port, cause }),
    }),
    (bound) => Effect.promise(() => bound.stop(true)),
  )
  const server = yield* listen(config.port, config.htmlPort === undefined ? "shared" : "desk")
  const trust = requestTrust(config, Number(server.url.port || "80"))
  dispatch.trust = trust
  if (trust instanceof ConflictingAuthority) return yield* trust
  if (config.htmlPort !== undefined) yield* listen(config.htmlPort, "html")

  const routes = yield* RouteFactory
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

  const { auth, secret } = yield* openIdentity(config, trust.desk)
  const authorize = access(auth, secret, trust.desk.origin, config.htmlOrigin ?? trust.desk.origin,
    (request) => web.handler(request), () => clock.currentTimeMillisUnsafe(), Context.get(context, LiveEvents).publishPreferences)
  dispatch.handle = async (request, pathname) => {
    const response = await authorize(request, pathname)
    if (response) return response
    observe?.(request)
    return pathname.startsWith(apiPrefix) || pathname.startsWith(htmlPrefix) || pathname === frameBindingPath
      ? web.handler(request)
      : staticResponse(request.method, pathname, request.headers)
  }
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin })) })
  return yield* Effect.never
}))
