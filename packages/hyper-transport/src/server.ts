import { requestPathname } from "@hyper/core"
import { hyperEffect } from "@hyper/effect"
import { RequestAccess } from "./services.ts"
import { Effect, Layer, ManagedRuntime } from "effect"
import type { Operation } from "./operations.ts"
import { respond } from "./transport.ts"

export { collectOperations } from "./operations.ts"

type AccessRole = "desk" | "extension"

function wildcardParameter(routePath: string, request: Request): string {
  const prefixSegments = routePath.split("/").filter((segment) => segment.length > 0).length - 1
  const rawPath = requestPathname(request).split("/").filter((segment) => segment.length > 0).slice(prefixSegments).join("/")
  if (!rawPath.includes("%")) return rawPath
  try {
    return decodeURIComponent(rawPath)
  } catch {
    return rawPath
  }
}

export const server = Effect.fnUntraced(function* <R>(
  layer: Layer.Layer<R>,
  routes: readonly Operation<R>[],
  maxRequestBytes: number,
  access: RequestAccess["Service"],
  disableLogger: boolean,
) {
  const roles = new WeakMap<Request, AccessRole>()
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
      preRoute: ({ req }) => runtime.runPromise(Effect.flatMap(RequestAccess, (check) => check(req)).pipe(
        Effect.map((result) => {
          if (result instanceof Response) return result
          roles.set(req, result)
          return undefined
        }),
      ), { signal: req.signal }),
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
      if (!wildcard) return respond(route, req, params, principal, disableLogger)
      const normalized = wildcardParameter(path, req)
      return respond(route, req, { ...params, "*": normalized }, principal, disableLogger)
    }
    for (const target of wildcard ? [path] : [path, path + "/"]) {
      const options = { meta: { rawBody: true, internal: target !== path } }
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
    fetch: async (request: Request) => built.fetch(request),
  }
})
