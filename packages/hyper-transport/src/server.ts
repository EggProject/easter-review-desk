import { requestPathname } from "@hyper/core"
import { hyperEffect } from "@hyper/effect"
import { RequestAccess } from "./services.ts"
import { Effect, Layer, ManagedRuntime } from "effect"
import type { Operation } from "./operations.ts"
import { respond } from "./transport.ts"

export { collectOperations } from "./operations.ts"

type AccessRole = "desk" | "extension"

function normalizedPathname(pathname: string): string {
  const withoutDuplicateSlashes = pathname.replace(/\/\/+/g, "/")
  return withoutDuplicateSlashes.length > 1 && withoutDuplicateSlashes.endsWith("/")
    ? withoutDuplicateSlashes.slice(0, -1)
    : withoutDuplicateSlashes
}

function matchingRequest(request: Request): Request | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null
  const pathname = requestPathname(request)
  const normalized = normalizedPathname(pathname)
  if (normalized === pathname) return null
  const url = request.url
  const schemeEnd = url.indexOf("://")
  const pathStart = url.indexOf("/", schemeEnd < 0 ? 0 : schemeEnd + 3)
  const beforePath = pathStart < 0 ? url : url.slice(0, pathStart)
  const afterPath = pathStart < 0 ? "" : url.slice(pathStart + pathname.length)
  return new Request(beforePath + normalized + afterPath, {
    method: request.method,
    headers: request.headers,
    signal: request.signal,
  })
}

export const server = Effect.fnUntraced(function* <R>(
  layer: Layer.Layer<R>,
  routes: readonly Operation<R>[],
  maxRequestBytes: number,
  access: RequestAccess["Service"],
  disableLogger: boolean,
) {
  const roles = new WeakMap<Request, AccessRole>()
  const originalRequests = new WeakMap<Request, Request>()
  const runtime = yield* Effect.acquireRelease(
    Effect.sync(() => ManagedRuntime.make(Layer.merge(layer, Layer.succeed(RequestAccess, access)))),
    (instance) => instance.disposeEffect,
  )
  yield* runtime.contextEffect
  const application = yield* Effect.acquireRelease(Effect.sync(() => hyperEffect({
    runtime,
    security: { bodyLimitBytes: maxRequestBytes, headers: false, hstsEnv: false, requestTimeoutMs: 0 },
  }).use({
    name: "desk-access",
    request: {
      preRoute: ({ req }) => {
        const originalRequest = originalRequests.get(req) ?? req
        return runtime.runPromise(Effect.flatMap(RequestAccess, (check) => check(originalRequest)).pipe(
          Effect.map((result) => {
            if (result instanceof Response) return result
            roles.set(req, result)
            return undefined
          }),
        ), { signal: originalRequest.signal })
      },
      onNotFound: () => new Response(null, { status: 404 }),
    },
  }).derive(({ req }) => {
    const principal = roles.get(req)
    roles.delete(req)
    return { submissionPrincipal: principal ?? "extension" }
  })), (app) => Effect.promise(() => app.close()))
  for (const route of routes) {
    const path = route.path.replace(/\/$/, "")
    const wildcard = path.endsWith("/*")
    const handle = ({ req, params, ctx }: {
      readonly req: Request
      readonly params: Readonly<Record<string, string>>
      readonly ctx: { readonly submissionPrincipal?: AccessRole }
    }) => {
      const principal: AccessRole = ctx.submissionPrincipal === "desk" ? "desk" : "extension"
      return respond(route, originalRequests.get(req) ?? req, params, principal, disableLogger)
    }
    const targets: Array<{ readonly target: string; readonly internal: boolean }> = [{ target: path, internal: false }]
    if (wildcard) {
      const emptyWildcard = path.slice(0, -2)
      if (emptyWildcard === "") {
        targets.push({ target: "/", internal: true })
      } else {
        targets.push({ target: emptyWildcard, internal: true }, { target: emptyWildcard + "/", internal: true })
      }
    } else {
      targets.push({ target: path + "/", internal: true })
    }
    for (const { target, internal } of targets) {
      const options = { meta: { rawBody: true, internal } }
      switch (route.method) {
        case "GET":
          application.get(target, options, handle)
          application.head(target, { meta: { ...options.meta, internal: true } }, handle)
          break
        case "POST": application.post(target, options, handle); break
        case "PATCH": application.patch(target, options, handle); break
        case "DELETE": application.delete(target, options, handle); break
        default: throw new Error("Unsupported HTTP operation " + route.method + " " + path)
      }
    }
  }
  const built = application.build()
  return {
    routes: built.routeList.filter(({ meta }) => !meta.internal),
    fetch: async (request: Request) => {
      const matched = matchingRequest(request)
      if (matched === null) return built.fetch(request)
      originalRequests.set(matched, request)
      return built.fetch(matched)
    },
  }
})
