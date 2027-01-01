import { requestPathname } from "@hyper/core"
import { hyperEffect } from "@hyper/effect"
import { RequestAccess } from "./services.ts"
import { Effect, Layer, ManagedRuntime } from "effect"
import type { Operation } from "./operations.ts"
import { respond } from "./transport.ts"

export { collectOperations } from "./operations.ts"

type AccessRole = "desk" | "extension"
type StreamingRequestInit = RequestInit & { duplex?: "half" }

type RequestMetadata = {
  readonly original: Request
  readonly invalid: boolean
  readonly decodedSegments: readonly string[] | undefined
}

type RequestContext = {
  readonly submissionPrincipal: AccessRole
  readonly originalUrl: string
  readonly decodedSegments: readonly string[] | undefined
}

type RawSegment = {
  readonly raw: string
  readonly decoded: string
}

const maxPathParameterLength = 100

function splitPathSegments(pathname: string): readonly RawSegment[] | null {
  let end = pathname.length
  for (let index = 0; index < pathname.length; index++) {
    const code = pathname.charCodeAt(index)
    if (code === 59 || code === 35) {
      end = index
      break
    }
  }
  const rawSegments = pathname.slice(0, end).split("/").filter((segment) => segment.length > 0)
  try {
    return rawSegments.map((raw) => ({ raw, decoded: decodeURIComponent(raw) }))
  } catch {
    return null
  }
}

function matchingPath(segments: readonly RawSegment[], staticWords: ReadonlyMap<string, string>): string {
  return "/" + segments.map(({ raw, decoded }) => staticWords.get(decoded.toLowerCase()) ?? raw).join("/")
}

function routeParams(
  params: Readonly<Record<string, string>>,
  decodedSegments: readonly string[] | undefined,
  namedIndexes: ReadonlyMap<string, number>,
  wildcardIndex: number | undefined,
): Record<string, string> | null {
  if (decodedSegments === undefined) {
    const fallback: Record<string, string> = {}
    for (const [name, value] of Object.entries(params)) {
      if (name !== "*" && value.length > maxPathParameterLength) return null
      fallback[name] = value
    }
    return fallback
  }
  const result: Record<string, string> = {}
  for (const name of Object.keys(params)) {
    if (name === "*") {
      if (wildcardIndex === undefined) return null
      result[name] = decodedSegments.slice(wildcardIndex).join("/")
      continue
    }
    const index = namedIndexes.get(name)
    if (index === undefined) return null
    const segment = decodedSegments[index]
    if (segment === undefined || segment.length > maxPathParameterLength) return null
    result[name] = segment
  }
  return result
}

function copyRequestWithUrl(request: Request, url: string): Request {
  if (request.url === url) return request
  const init: StreamingRequestInit = {
    method: request.method,
    headers: request.headers,
    signal: request.signal,
  }
  if (request.method !== "GET" && request.method !== "HEAD" && request.body !== null) {
    init.body = request.body
    init.duplex = "half"
  }
  return new Request(url, init)
}

function requestUrlWithPath(request: Request, rawPath: string, path: string): string {
  const url = request.url
  const schemeEnd = url.indexOf("://")
  const pathStart = url.indexOf("/", schemeEnd < 0 ? 0 : schemeEnd + 3)
  if (pathStart < 0) return url
  return url.slice(0, pathStart) + path + url.slice(pathStart + rawPath.length)
}

export const server = Effect.fnUntraced(function* <R>(
  layer: Layer.Layer<R>,
  routes: readonly Operation<R>[],
  maxRequestBytes: number,
  access: RequestAccess["Service"],
  disableLogger: boolean,
) {
  const stopping = new AbortController()
  const requests = new Set<Promise<Response>>()
  const streams = new Set<Promise<undefined>>()
  const trackStream = () => {
    const closed = Promise.withResolvers<undefined>()
    streams.add(closed.promise)
    return () => {
      streams.delete(closed.promise)
      closed.resolve(undefined)
    }
  }
  const roles = new WeakMap<Request, AccessRole>()
  const requestMetadata = new WeakMap<Request, RequestMetadata>()
  const staticWords = new Map<string, string>()
  const runtime = yield* Effect.acquireRelease(
    Effect.sync(() => ManagedRuntime.make(Layer.merge(layer, Layer.succeed(RequestAccess, access)))),
    (instance) => instance.disposeEffect,
  )
  yield* runtime.contextEffect
  const application = yield* Effect.acquireRelease(Effect.sync(() => hyperEffect({
    runtime,
    security: {
      bodyLimitBytes: maxRequestBytes,
      headers: false,
      hstsEnv: false,
      requestTimeoutMs: 0,
      rejectMethodOverride: false,
    },
  }).use({
    name: "desk-access",
    request: {
      preRoute: ({ req }) => {
        const metadata = requestMetadata.get(req)
        const originalRequest = metadata?.original ?? req
        return runtime.runPromise(Effect.flatMap(RequestAccess, (check) => check(originalRequest)).pipe(
          Effect.map((result) => {
            if (result instanceof Response) return result
            if (metadata?.invalid) return new Response(null, { status: 404 })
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
    const metadata = requestMetadata.get(req)
    requestMetadata.delete(req)
    return {
      submissionPrincipal: principal ?? "extension",
      originalUrl: metadata?.original.url ?? req.url,
      decodedSegments: metadata?.decodedSegments,
    }
  })), (app) => Effect.promise(() => app.close()))
  for (const route of routes) {
    const path = route.path.replace(/\/$/, "")
    const patternSegments = path === "/" || path === "" ? [] : path.slice(1).split("/")
    const namedIndexes = new Map<string, number>()
    let wildcardIndex: number | undefined
    for (const [index, segment] of patternSegments.entries()) {
      if (segment.startsWith("*")) {
        wildcardIndex = index
      } else if (segment.startsWith(":")) {
        namedIndexes.set(segment.slice(1), index)
      } else {
        const name = segment.toLowerCase()
        if (!staticWords.has(name)) staticWords.set(name, segment)
      }
    }
    const wildcard = path.endsWith("/*")
    const handle = ({ req, params, ctx }: {
      readonly req: Request
      readonly params: Readonly<Record<string, string>>
      readonly ctx: RequestContext
    }) => {
      const principal: AccessRole = ctx.submissionPrincipal === "desk" ? "desk" : "extension"
      const decodedParams = routeParams(params, ctx.decodedSegments, namedIndexes, wildcardIndex)
      if (decodedParams === null) return Effect.succeed(new Response(null, { status: 404 }))
      return respond(route, copyRequestWithUrl(req, ctx.originalUrl), decodedParams, principal,
        disableLogger, stopping.signal, trackStream)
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
  // Hyper handles fetches on the listener owned by the application. Its
  // close method only drains listeners that Hyper started itself.
  yield* Effect.addFinalizer(() => Effect.promise(async () => {
    stopping.abort()
    await Promise.allSettled(requests)
    await Promise.all(streams)
  }))
  const dispatch = async (request: Request) => {
    const rawPath = requestPathname(request)
    const segments = splitPathSegments(rawPath)
    if (segments === null) {
      requestMetadata.set(request, { original: request, invalid: true, decodedSegments: undefined })
      return built.fetch(request)
    }
    const targetUrl = requestUrlWithPath(request, rawPath, matchingPath(segments, staticWords))
    if (targetUrl === request.url) {
      requestMetadata.set(request, { original: request, invalid: false, decodedSegments: undefined })
      return built.fetch(request)
    }
    const decodedSegments = segments.map(({ decoded }) => decoded)
    const matchingRequest = copyRequestWithUrl(request, targetUrl)
    requestMetadata.set(matchingRequest, { original: request, invalid: false, decodedSegments })
    return built.fetch(matchingRequest)
  }
  return {
    routes: built.routeList.filter(({ meta }) => !meta.internal),
    fetch: async (request: Request) => {
      if (stopping.signal.aborted) return new Response(null, { status: 503 })
      const response = dispatch(request)
      requests.add(response)
      try {
        return await response
      } finally {
        requests.delete(response)
      }
    },
  }
})
