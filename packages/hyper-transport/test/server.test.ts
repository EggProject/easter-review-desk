import { SubmissionPrincipal } from "@easter-review-desk/identity/principal"
import { expect, it } from "@effect/vitest"
import { Context, Effect, Layer, Logger } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { vi } from "vitest"
import { server } from "@easter-review-desk/hyper-transport/server"

class Prefix extends Context.Service<Prefix, string>()("transport/test/Prefix") {}

type StreamingRequestInit = RequestInit & { duplex?: "half" }

const NativeRequest = Request

function StreamingRequestBody(input: string | Request, init?: RequestInit): Request {
  const streaming: StreamingRequestInit = init === undefined ? {} : { ...init }
  if (streaming.body instanceof ReadableStream && streaming.duplex === undefined) streaming.duplex = "half"
  return new NativeRequest(input, streaming)
}

it.live("builds services before readiness, shares them across requests and releases them on close", () =>
  Effect.gen(function* () {
    const lifecycle: string[] = []
    const layer = Layer.effect(Prefix, Effect.acquireRelease(
      Effect.sync(() => {
        lifecycle.push("open")
        return "record "
      }),
      () => Effect.sync(() => { lifecycle.push("close") }),
    ))
    const route = HttpRouter.route("GET", "/records/:id", Effect.gen(function* () {
      const { params } = yield* HttpRouter.RouteContext
      return HttpServerResponse.text((yield* Prefix) + (params.id ?? ""))
    }))
    yield* Effect.scoped(Effect.gen(function* () {
      const app = yield* server(layer, [route], Number.MAX_SAFE_INTEGER, () => Effect.succeed("desk" as const), true)
      expect(lifecycle).toEqual(["open"])
      expect(app.routes.map(({ method, path }) => [method, path])).toEqual([["GET", "/records/:id"]])
      for (const id of ["a b", "other"]) {
        const response = yield* Effect.promise(() => app.fetch(new Request("http://localhost/records/" + encodeURIComponent(id))))
        expect(yield* Effect.promise(() => response.text())).toBe("record " + id)
        expect(lifecycle).toEqual(["open"])
      }
    }))
    expect(lifecycle).toEqual(["open", "close"])
  }))

it.live("uses the verified principal even when a caller sends an API key header", () =>
  Effect.scoped(Effect.gen(function* () {
    const route = HttpRouter.route("POST", "/submit", Effect.map(SubmissionPrincipal, (name) =>
      HttpServerResponse.text(name)))
    const app = yield* server(Layer.empty, [route], Number.MAX_SAFE_INTEGER,
      (request) => Effect.succeed(request.headers.has("verified") ? "extension" as const : "desk" as const), true)
    for (const principal of ["extension", "desk"]) {
      const headers = new Headers({ "x-api-key": "untrusted" })
      if (principal === "extension") headers.set("verified", "test")
      const response = yield* Effect.promise(() => app.fetch(new Request("http://localhost/submit", { method: "POST", headers })))
      expect(yield* Effect.promise(() => response.text())).toBe(principal)
    }
  })))

it.live("keeps the verified principal for empty, known-length and streamed submission bodies", () => Effect.gen(function* () {
  const nativeRequest = Request
  yield* Effect.scoped(Effect.gen(function* () {
    yield* Effect.acquireRelease(
      Effect.sync(() => { vi.stubGlobal("Request", StreamingRequestBody) }),
      () => Effect.sync(() => { vi.unstubAllGlobals() }),
    )
    const route = HttpRouter.route("POST", "/submit", (request) => Effect.gen(function* () {
      const principal = yield* SubmissionPrincipal
      const body = yield* request.text
      return HttpServerResponse.text(`${principal}:${body}`)
    }))
    const app = yield* server(Layer.empty, [route], Number.MAX_SAFE_INTEGER,
      (request) => Effect.succeed(request.headers.has("verified") ? "extension" as const : "desk" as const), true)
    for (const principal of ["extension", "desk"] as const) {
      const headers = new Headers({ "x-api-key": "untrusted" })
      if (principal === "extension") headers.set("verified", "test")
      const withLength = new Request("http://localhost/submit", { method: "POST", headers: new Headers(headers), body: "sample" })
      withLength.headers.set("content-length", "6")
      expect(withLength.headers.get("content-length")).toBe("6")
      const requests = [
        [new Request("http://localhost/submit", { method: "POST", headers: new Headers(headers) }), ""],
        [withLength, "sample"],
        [new Request("http://localhost/submit", { method: "POST", headers: new Headers(headers), body: new Blob(["sample"]).stream() }), "sample"],
      ] as const
      for (const [request, body] of requests) {
        const response = yield* Effect.promise(() => app.fetch(request))
        expect(response.status).toBe(200)
        expect(yield* Effect.promise(() => response.text())).toBe(`${principal}:${body}`)
      }
    }
  }))
  expect(globalThis.Request).toBe(nativeRequest)
}))

it.live("collapses duplicate literal slashes in wildcard params and leaves the other inputs intact", () =>
  Effect.scoped(Effect.gen(function* () {
    const wildcard = HttpRouter.route("GET", "/files/*", Effect.gen(function* () {
      const { params } = yield* HttpRouter.RouteContext
      const request = yield* HttpServerRequest.HttpServerRequest
      return HttpServerResponse.text(`${params["*"] ?? ""}|${request.url}`)
    }))
    const named = HttpRouter.route("GET", "/named/:id", Effect.gen(function* () {
      const { params } = yield* HttpRouter.RouteContext
      return HttpServerResponse.text(params.id ?? "")
    }))
    const app = yield* server(Layer.empty, [wildcard, named], Number.MAX_SAFE_INTEGER,
      () => Effect.succeed("desk" as const), true)
    const cases = [
      ["/files/assets/", "assets"],
      ["/files/assets///", "assets"],
      ["/files/assets%2F/", "assets/"],
      ["/files/file%2Fx//%2Fy", "file/x//y"],
      ["/files/assets//logo.png?keep=1&second=2", "assets/logo.png"],
      ["/files//assets///logo.png", "assets/logo.png"],
      ["/files/a%2F%2Fb?x=1", "a//b"],
      ["/files/a%2Fb", "a/b"],
    ] as const
    for (const [address, value] of cases) {
      const response = yield* Effect.promise(() => app.fetch(new Request("http://localhost" + address)))
      expect(response.status).toBe(200)
      expect(yield* Effect.promise(() => response.text())).toBe(value + "|" + address)
    }
    const response = yield* Effect.promise(() => app.fetch(new Request("http://localhost/named/a%20b?keep=1")))
    expect(yield* Effect.promise(() => response.text())).toBe("a b")
  })))

it.live("reports operation failures with safe diagnostics and keeps the response intact", () =>
  Effect.scoped(Effect.gen(function* () {
    const logs: Array<{ level: string; line: string }> = []
    const collector = Logger.make((options) => {
      logs.push({ level: options.logLevel, line: Logger.formatLogFmt.log(options) })
    })
    const healthy = HttpRouter.route("GET", "/healthy", Effect.succeed(HttpServerResponse.text("ok")))
    const invalid = HttpRouter.route("GET", "/invalid", Effect.succeed(HttpServerResponse.empty({ status: 400 })))
    const interrupted = HttpRouter.route("GET", "/interrupted", Effect.interrupt)
    const failure = HttpRouter.route("GET", "/diagnostic", Effect.die(new Error("synthetic-fixture-failure")))
    const app = yield* server(Logger.layer([collector]), [healthy, invalid, interrupted, failure], Number.MAX_SAFE_INTEGER,
      () => Effect.succeed("desk" as const), true)
    const healthyResponse = yield* Effect.promise(() => app.fetch(new Request("http://localhost/healthy")))
    expect(healthyResponse.status).toBe(200)
    const invalidResponse = yield* Effect.promise(() => app.fetch(new Request("http://localhost/invalid")))
    expect(invalidResponse.status).toBe(400)
    const interruptedResponse = yield* Effect.promise(() => app.fetch(new Request("http://localhost/interrupted")))
    expect(interruptedResponse.status).toBe(503)
    expect(logs).toEqual([])
    const failedResponse = yield* Effect.promise(() => app.fetch(new Request("http://localhost/diagnostic?secret=synthetic-query", {
      headers: { "x-private-token": "synthetic-private-header" },
    })))
    expect(failedResponse.status).toBe(500)
    expect(yield* Effect.promise(() => failedResponse.text())).toBe("")
    expect(logs).toHaveLength(1)
    expect(logs[0]?.level).toBe("Error")
    const line = logs[0]?.line ?? ""
    expect(line).toContain("route=/diagnostic")
    expect(line).toContain("status=500")
    expect(line).toContain("errorKind=defect")
    expect(line).not.toContain("synthetic-fixture-failure")
    expect(line).not.toContain("synthetic-query")
    expect(line).not.toContain("synthetic-private-header")
    expect(line).not.toContain("localhost")
  })))

it.live("matches the previous router's HTML wildcard behavior while keeping access on the original request", () =>
  Effect.scoped(Effect.gen(function* () {
    let handlerCalls = 0
    let deny = false
    const checks: Request[] = []
    const html = HttpRouter.route("GET", "/html/:reviewId/:round/*", Effect.gen(function* () {
      handlerCalls += 1
      const { params } = yield* HttpRouter.RouteContext
      const request = yield* HttpServerRequest.HttpServerRequest
      const reviewId = params.reviewId ?? ""
      const round = params.round ?? ""
      const file = params["*"] ?? ""
      if (reviewId.length === 0 || round.length === 0 || file.length === 0) {
        return HttpServerResponse.empty({ status: 400 })
      }
      return HttpServerResponse.text(`${reviewId}|${round}|${file}|${request.url}`)
    }))
    const app = yield* server(Layer.empty, [html], Number.MAX_SAFE_INTEGER, (request) => {
      checks.push(request)
      return Effect.succeed(deny ? new Response(null, { status: 403 }) : "desk" as const)
    }, true)
    expect(app.routes.map(({ method, path }) => [method, path])).toEqual([["GET", "/html/:reviewId/:round/*"]])

    for (const method of ["GET", "HEAD"] as const) {
      for (const address of [
        "/html/sample/1",
        "/html/sample/1/",
        "/html/%C3%A9/2",
        "/html/%C3%A9/2/",
        "/html/sample/invalid",
        "/html/sample/invalid/",
        "/html/sample/0",
        "/html/sample/1//",
      ]) {
        const request = new Request("http://localhost" + address, { method })
        checks.length = 0
        const response = yield* Effect.promise(() => app.fetch(request))
        expect(response.status).toBe(400)
        expect(yield* Effect.promise(() => response.text())).toBe("")
        expect(checks).toHaveLength(1)
        expect(checks[0]).toBe(request)
      }
      for (const address of ["/html/sample", "/html/"]) {
        const request = new Request("http://localhost" + address, { method })
        checks.length = 0
        const response = yield* Effect.promise(() => app.fetch(request))
        expect(response.status).toBe(404)
        expect(yield* Effect.promise(() => response.text())).toBe("")
        expect(checks).toHaveLength(1)
        expect(checks[0]).toBe(request)
      }
    }

    const repeatedAddress = "/html//sample///1/a%2F%2Fb//c/?keep=1"
    const repeatedUrl = "http://localhost" + repeatedAddress
    for (const method of ["GET", "HEAD"] as const) {
      const request = new Request(repeatedUrl, { method })
      checks.length = 0
      handlerCalls = 0
      const response = yield* Effect.promise(() => app.fetch(request))
      expect(response.status).toBe(200)
      const body = yield* Effect.promise(() => response.text())
      expect(body).toBe(method === "HEAD" ? "" : `sample|1|a//b/c|${repeatedAddress}`)
      expect(handlerCalls).toBe(1)
      expect(checks).toHaveLength(1)
      expect(checks[0]).toBe(request)
    }

    deny = true
    for (const method of ["GET", "HEAD"] as const) {
      const request = new Request(repeatedUrl, { method })
      checks.length = 0
      handlerCalls = 0
      const response = yield* Effect.promise(() => app.fetch(request))
      expect(response.status).toBe(403)
      expect(yield* Effect.promise(() => response.text())).toBe("")
      expect(handlerCalls).toBe(0)
      expect(checks).toHaveLength(1)
      expect(checks[0]).toBe(request)
    }
    deny = false
  })))
