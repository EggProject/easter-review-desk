import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { access } from "./identity.ts"
import { openIdentity } from "@easter-review-desk/identity/identity"
import { SubmissionPrincipal } from "@easter-review-desk/identity/principal"
import { htmlPrefix, frameBindingPath } from "@easter-review-desk/frame-messages/frame-messages"
import { config as settings } from "../config.ts"
import { Clock, Context, Effect, Layer, Schema } from "effect"
import { Migrator } from "effect/sql"
import { HttpRouter } from "effect/http"
import { migrate, storeLayer } from "@easter-review-desk/storage/storage"
import type { ServerConfig } from "./config.ts"
import { MigrationPlan, startup } from "./store.ts"
import { apiPrefix, ConflictingAuthority, type ListenerRole, requestTrust } from "./request-trust.ts"
import { RouteFactory, routes } from "./routes.ts"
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
  yield* migrate(yield* MigrationPlan, startup).pipe(
    Effect.provideContext(context),
    Effect.mapError(error => error._tag === "MigrationError"
      ? new Migrator.MigrationError({ kind: error.kind, message: error.message })
      : new Migrator.MigrationError({ kind: "Failed", message: `PostgreSQL migration failed (${error.reason._tag})` })),
  )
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

  const register = yield* RouteFactory
  const routerFailure = (cause: unknown) => new RouterInitializationFailed({ cause })
  const web = yield* Effect.acquireRelease(
    Effect.try({
      try: () => HttpRouter.toWebHandler(routes(config.dataFolder, trust.desk, register).pipe(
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

  const { auth, secret } = yield* openIdentity(config, trust.desk, settings)
  const desk = Context.make(SubmissionPrincipal, "desk")
  const extension = Context.make(SubmissionPrincipal, "extension")
  const authorize = access(auth, secret, trust.desk.origin, config.htmlOrigin ?? trust.desk.origin,
    (request) => web.handler(request, desk), () => clock.currentTimeMillisUnsafe(), Context.get(context, LiveEvents).publishPreferences)
  dispatch.handle = async (request, pathname) => {
    const response = await authorize(request, pathname, () => {
      observe?.(request)
      return web.handler(request, extension)
    })
    if (response) return response
    observe?.(request)
    return pathname.startsWith(apiPrefix) || pathname.startsWith(htmlPrefix) || pathname === frameBindingPath
      ? web.handler(request, desk)
      : staticResponse(request.method, pathname, request.headers)
  }
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin })) })
  return yield* Effect.never
}))
