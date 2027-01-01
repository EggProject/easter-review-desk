import { config as settings, type ServerConfig, apiPrefix, ConflictingAuthority, type ListenerRole, requestTrust } from "../settings.ts"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import { access } from "./identity.ts"
import { openIdentity } from "@easter-review-desk/identity/identity"
import { collectOperations, server as createServer } from "@easter-review-desk/hyper-transport/server"
import { htmlPrefix, frameBindingPath } from "@easter-review-desk/frame-messages/frame-messages"
import { Clock, Context, Effect, Layer, Schema } from "effect"
import { prepareStore } from "./prepare.ts"
import { RouteFactory, routeServices } from "./routes.ts"
import { services } from "./services.ts"
import { loadStatic } from "./settings.ts"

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

// Stop waiting for unfinished request bodies without cancelling a write
// whose complete input is already being committed. Pull only after access
// checks have let the handler read the original body.
function incoming(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      reader ??= body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>(), { signal }).getReader()
      const part = await reader.read()
      if (part.done) controller.close()
      else controller.enqueue(part.value)
    },
    cancel: (reason: unknown) => reader ? reader.cancel(reason) : body.cancel(reason),
  }, { highWaterMark: 0 })
}

export const serve = (config: ServerConfig, observe?: (request: Request) => void) => Effect.scoped(Effect.gen(function* () {
  if (config.port !== 0) {
    const initial = requestTrust(config, config.port)
    if (initial instanceof ConflictingAuthority) return yield* initial
  }
  const staticResponse = yield* loadStatic(undefined, undefined, config.htmlOrigin ?? "")
  const store = yield* prepareStore(config)
  const context = yield* Layer.build(services(config.dataFolder, Layer.succeedContext(store)))
  const clock = yield* Clock.Clock

  const stopping = new AbortController()
  const listeners = new WeakMap<Request, ListenerRole>()
  let handle: ((request: Request) => Promise<Response>) | undefined
  const listen = (port: number, role: ListenerRole) => Effect.acquireRelease(
    Effect.try({
      try: () => Bun.serve({
        hostname: config.host,
        port,
        ...transport,
        fetch: (request): Response | Promise<Response> => {
          if (!handle) return new Response(null, { status: 503 })
          const input = request.body === null ? request : new Request(request, {
            body: incoming(request.body, AbortSignal.any([request.signal, stopping.signal])),
          })
          listeners.set(input, role)
          return handle(input)
        },
      }),
      catch: (cause) => new ListenerBindingFailed({ host: config.host, port, cause }),
    }),
    (bound) => Effect.promise(() => bound.stop(true)),
  )
  const server = yield* listen(config.port, config.htmlPort === undefined ? "shared" : "desk")
  const trust = requestTrust(config, Number(server.url.port || "80"))
  if (trust instanceof ConflictingAuthority) return yield* trust
  if (config.htmlPort !== undefined) yield* listen(config.htmlPort, "html")

  const register = yield* RouteFactory
  const routerFailure = (cause: unknown) => new RouterInitializationFailed({ cause })
  const environment = yield* Layer.build(routeServices.pipe(
    Layer.provideMerge(Layer.succeedContext(Context.add(context, Clock.Clock, clock))),
  ))
  const operations = yield* Effect.suspend(() => collectOperations(register(config.dataFolder, trust.desk).pipe(
    Layer.provide(Layer.succeedContext(environment)),
  ))).pipe(Effect.catchDefect((cause) => Effect.fail(routerFailure(cause))))

  const { auth, secret } = yield* openIdentity(config, trust.desk, settings)
  const internal = new WeakMap<Request, "desk" | "extension">()
  const forward = async (request: Request, principal: "desk" | "extension" = "desk"): Promise<Response> => {
    if (!handle) return new Response(null, { status: 503 })
    internal.set(request, principal)
    return handle(request)
  }
  const live = Context.get(context, LiveEvents)
  const authorize = access(auth, secret, trust.desk.origin, config.htmlOrigin ?? trust.desk.origin,
    forward, () => clock.currentTimeMillisUnsafe(), live.commit)
  const check = Effect.fnUntraced(function* (request: Request) {
    const principal = internal.get(request)
    if (principal) {
      internal.delete(request)
      return principal
    }
    const role = listeners.get(request)
    if (!role) return new Response(null, { status: 403 })
    const pathname = trust.check(request, role)
    if (pathname instanceof Response) return pathname
    const response = yield* authorize(request, pathname, () => {
      observe?.(request)
      return forward(request, "extension")
    })
    if (response) return response
    observe?.(request)
    if (pathname.startsWith(apiPrefix) || pathname.startsWith(htmlPrefix) || pathname === frameBindingPath) return "desk" as const
    return staticResponse(request.method, pathname, request.headers)
  })
  const web = yield* createServer(Layer.succeedContext(environment), operations, settings.maxRequestBytes,
    check, settings.tests.disableLogger).pipe(Effect.catchDefect((cause) => Effect.fail(routerFailure(cause))))
  yield* Effect.acquireRelease(
    Effect.sync(() => { handle = web.fetch }),
    () => Effect.sync(() => {
      handle = undefined
      stopping.abort()
    }),
  )
  yield* Effect.sync(() => { console.log(JSON.stringify({ url: server.url.origin })) })
  return yield* Effect.never
}))
