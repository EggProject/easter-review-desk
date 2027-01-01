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

it.live("matches FindMyWay paths across methods with decoding and parameter limits", () =>
  Effect.scoped(Effect.gen(function* () {
    const review = HttpRouter.route("GET", "/api/reviews/:reviewId", (request) =>
      Effect.gen(function* () {
        const { params } = yield* HttpRouter.RouteContext
        return HttpServerResponse.text(`${params.reviewId ?? ""}|${request.url}`)
      }))
    const decide = HttpRouter.route("POST", "/api/reviews/:reviewId/decisions", (request) =>
      Effect.gen(function* () {
        const { params } = yield* HttpRouter.RouteContext
        const body = yield* request.text
        return HttpServerResponse.text(`${params.reviewId ?? ""}|${request.method}|${request.url}|${body}`)
      }))
    const named = HttpRouter.route("GET", "/named/:id", (request) =>
      Effect.gen(function* () {
        const { params } = yield* HttpRouter.RouteContext
        return HttpServerResponse.text(`${params.id ?? ""}|${request.url}`)
      }))
    const files = HttpRouter.route("GET", "/files/*", (request) =>
      Effect.gen(function* () {
        const { params } = yield* HttpRouter.RouteContext
        return HttpServerResponse.text(`${params["*"] ?? ""}|${request.url}`)
      }))
    const html = HttpRouter.route("GET", "/html/:reviewId/:round/*", (request) =>
      Effect.gen(function* () {
        const { params } = yield* HttpRouter.RouteContext
        return HttpServerResponse.text(`${params.reviewId ?? ""}|${params.round ?? ""}|${params["*"] ?? ""}|${request.url}`)
      }))
    const app = yield* server(Layer.empty, [review, decide, named, files, html], Number.MAX_SAFE_INTEGER,
      () => Effect.succeed("desk" as const), true)

    const longWildcard = "a".repeat(101) + "/B"
    const getCases: ReadonlyArray<readonly [string, number, string]> = [
      ["/api/Reviews/MiXeD", 200, "MiXeD|/api/Reviews/MiXeD"],
      ["/api/review%73/MiXeD", 200, "MiXeD|/api/review%73/MiXeD"],
      ["/api//reviews///MiXeD/", 200, "MiXeD|/api//reviews///MiXeD/"],
      ["/api/Reviews/Reviews", 200, "Reviews|/api/Reviews/Reviews"],
      ["/api/reviews/MiXeD?q=//A%2F", 200, "MiXeD|/api/reviews/MiXeD?q=//A%2F"],
      ["/api/reviews/ok?keep=%", 200, "ok|/api/reviews/ok?keep=%"],
      ["/named/a%2Fb", 200, "a/b|/named/a%2Fb"],
      ["/named/a%3Bb", 200, "a;b|/named/a%3Bb"],
      ["/named/a%252Fb", 200, "a%2Fb|/named/a%252Fb"],
      ["/named/%zz", 404, ""],
      ["/named/%E0%A4%A", 404, ""],
      ["/named/%C3%28", 404, ""],
      ["/files/%zz", 404, ""],
      ["/html/Ab/1/style.css;v=2", 200, "Ab|1|style.css|/html/Ab/1/style.css;v=2"],
      ["/files/Reviews//API", 200, "Reviews/API|/files/Reviews//API"],
      ["/files/" + longWildcard, 200, longWildcard + "|/files/" + longWildcard],
      ["/api/reviews/k%C3%A9t%5Coldal", 200, "két\\oldal|/api/reviews/k%C3%A9t%5Coldal"],
      ["/api/reviews/k%C3%A9t%5COldal", 200, "két\\Oldal|/api/reviews/k%C3%A9t%5COldal"],
      ["/api/reviews/%5C", 200, "\\|/api/reviews/%5C"],
      ["/api/reviews/%5C%5C", 200, "\\\\|/api/reviews/%5C%5C"],
      ["/api/reviews/%00", 200, "\u0000|/api/reviews/%00"],
    ]
    for (const [address, status, body] of getCases) {
      const response = yield* Effect.promise(() => app.fetch(new Request("http://localhost" + address)))
      expect(response.status).toBe(status)
      expect(yield* Effect.promise(() => response.text())).toBe(body)
    }

    const hundred = "a".repeat(100)
    const exactResponse = yield* Effect.promise(() => app.fetch(new Request("http://localhost/api/reviews/" + hundred)))
    expect(exactResponse.status).toBe(200)
    expect(yield* Effect.promise(() => exactResponse.text())).toBe(hundred + "|/api/reviews/" + hundred)
    const overResponse = yield* Effect.promise(() => app.fetch(new Request("http://localhost/api/reviews/" + "a".repeat(101))))
    expect(overResponse.status).toBe(404)
    const emoji100 = "😀".repeat(50)
    const emoji100Address = "/named/" + encodeURIComponent(emoji100)
    const emoji100Response = yield* Effect.promise(() => app.fetch(new Request("http://localhost" + emoji100Address)))
    expect(emoji100Response.status).toBe(200)
    expect(yield* Effect.promise(() => emoji100Response.text())).toBe(emoji100 + "|" + emoji100Address)
    const emojiOver = "/named/" + encodeURIComponent("😀".repeat(51))
    const emojiOverResponse = yield* Effect.promise(() => app.fetch(new Request("http://localhost" + emojiOver)))
    expect(emojiOverResponse.status).toBe(404)

    const postCases: ReadonlyArray<readonly [string, string]> = [
      ["/api/reviews//MiXeD/decisions", "MiXeD"],
      ["/api/review%73/MiXeD/decisions", "MiXeD"],
      ["/API/REVIEWS/MiXeD/DECISIONS", "MiXeD"],
    ]
    for (const [address, reviewId] of postCases) {
      const response = yield* Effect.promise(() => app.fetch(new Request("http://localhost" + address, {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": "2" },
        body: "{}",
      })))
      expect(response.status).toBe(200)
      expect(yield* Effect.promise(() => response.text())).toBe(`${reviewId}|POST|${address}|{}`)
    }

    const headResponse = yield* Effect.promise(() => app.fetch(new Request("http://localhost/api/Reviews/MiXeD", { method: "HEAD" })))
    expect(headResponse.status).toBe(200)
    expect(yield* Effect.promise(() => headResponse.text())).toBe("")
  })))

it.live("omits the wildcard parameter when the HTML wildcard is empty", () =>
  Effect.scoped(Effect.gen(function* () {
    const html = HttpRouter.route("GET", "/html/:reviewId/:round/*", Effect.gen(function* () {
      const { params } = yield* HttpRouter.RouteContext
      return HttpServerResponse.text(JSON.stringify({
        keys: Object.keys(params).sort(),
        wildcard: Object.hasOwn(params, "*"),
      }))
    }))
    const app = yield* server(Layer.empty, [html], Number.MAX_SAFE_INTEGER,
      () => Effect.succeed("desk" as const), true)
    for (const [address, keys, wildcard] of [
      ["/html/Ab/1/", ["reviewId", "round"], false],
      ["/html/Ab/1/style.css", ["*", "reviewId", "round"], true],
    ] as const) {
      const response = yield* Effect.promise(() => app.fetch(new Request("http://localhost" + address)))
      expect(response.status).toBe(200)
      expect(yield* Effect.promise(() => response.text())).toBe(JSON.stringify({ keys, wildcard }))
    }
  })))

it.live("keeps method override inputs inert and checks access once on the original request", () =>
  Effect.scoped(Effect.gen(function* () {
    const checks: Request[] = []
    let deny = false
    let getCalls = 0
    let postCalls = 0
    const getRoute = HttpRouter.route("GET", "/api/reviews/:reviewId", (request) =>
      Effect.gen(function* () {
        getCalls += 1
        const { params } = yield* HttpRouter.RouteContext
        return HttpServerResponse.text(`${request.method}:${params.reviewId ?? ""}`)
      }))
    const postRoute = HttpRouter.route("POST", "/api/reviews/:reviewId", (request) =>
      Effect.gen(function* () {
        postCalls += 1
        const { params } = yield* HttpRouter.RouteContext
        return HttpServerResponse.text(`${request.method}:${params.reviewId ?? ""}`)
      }))
    const app = yield* server(Layer.empty, [getRoute, postRoute], Number.MAX_SAFE_INTEGER, (request) => {
      checks.push(request)
      return Effect.succeed(deny ? new Response(null, { status: 403 }) : "desk" as const)
    }, true)

    const overrides: ReadonlyArray<readonly [string, Record<string, string>]> = [
      ["?_method=POST", {}],
      ["", { "x-http-method-override": "POST" }],
      ["", { "x-http-method": "POST" }],
      ["", { "x-method-override": "POST" }],
    ]
    for (const [query, headers] of overrides) {
      for (const rejected of [false, true]) {
        deny = rejected
        checks.length = 0
        getCalls = 0
        postCalls = 0
        const request = new Request("http://localhost/api/Reviews/MiXeD" + query, { method: "GET", headers })
        const response = yield* Effect.promise(() => app.fetch(request))
        expect(response.status).toBe(rejected ? 403 : 200)
        expect(yield* Effect.promise(() => response.text())).toBe(rejected ? "" : "GET:MiXeD")
        expect(getCalls).toBe(rejected ? 0 : 1)
        expect(postCalls).toBe(0)
        expect(checks).toHaveLength(1)
        expect(checks[0]).toBe(request)
      }
    }

    deny = false
    checks.length = 0
    getCalls = 0
    postCalls = 0
    const postRequest = new Request("http://localhost/api/reviews/MiXeD?_method=GET", {
      method: "POST",
      headers: { "content-type": "application/json" },
    })
    const postResponse = yield* Effect.promise(() => app.fetch(postRequest))
    expect(postResponse.status).toBe(200)
    expect(yield* Effect.promise(() => postResponse.text())).toBe("POST:MiXeD")
    expect(getCalls).toBe(0)
    expect(postCalls).toBe(1)
    expect(checks).toHaveLength(1)
    expect(checks[0]).toBe(postRequest)
  })))

it.live("checks access before rejecting malformed paths without reading the body", () =>
  Effect.scoped(Effect.gen(function* () {
    const checks: Request[] = []
    let deny = false
    let handlerCalls = 0
    const decide = HttpRouter.route("POST", "/api/reviews/:reviewId/decisions", Effect.sync(() => {
      handlerCalls += 1
      return HttpServerResponse.empty({ status: 200 })
    }))
    const app = yield* server(Layer.empty, [decide], Number.MAX_SAFE_INTEGER, (request) => {
      checks.push(request)
      return Effect.succeed(deny ? new Response(null, { status: 403 }) : "desk" as const)
    }, true)

    for (const address of ["/api/reviews/%zz/decisions", "/api/reviews/%E0%A4%A/decisions"]) {
      for (const rejected of [false, true]) {
        deny = rejected
        checks.length = 0
        handlerCalls = 0
        const request = new Request("http://localhost" + address, { method: "POST", body: "{}" })
        const response = yield* Effect.promise(() => app.fetch(request))
        expect(response.status).toBe(rejected ? 403 : 404)
        expect(yield* Effect.promise(() => response.text())).toBe("")
        expect(handlerCalls).toBe(0)
        expect(checks).toHaveLength(1)
        expect(checks[0]).toBe(request)
      }
    }
  })))

it.live("gives a non-canonical write the limited body, original URL, query, principal and signal", () =>
  Effect.scoped(Effect.gen(function* () {
    const controller = new AbortController()
    let observedSignal: AbortSignal | undefined
    const decide = HttpRouter.route("POST", "/api/reviews/:reviewId/decisions", (request) =>
      Effect.gen(function* () {
        const { params } = yield* HttpRouter.RouteContext
        const principal = yield* SubmissionPrincipal
        const parsed = yield* HttpServerRequest.ParsedSearchParams
        const body = yield* request.text
        const source = request.source
        if (source instanceof NativeRequest) observedSignal = source.signal
        const signalPreserved = observedSignal !== undefined && !observedSignal.aborted
        const query = Array.isArray(parsed.q) ? parsed.q.join(",") : parsed.q ?? ""
        return HttpServerResponse.text([
          params.reviewId ?? "", principal, request.method, request.url, request.originalUrl,
          query, String(signalPreserved), body,
        ].join("|"))
      }))
    const app = yield* server(Layer.empty, [decide], Number.MAX_SAFE_INTEGER,
      () => Effect.succeed("desk" as const), true)
    const address = "/api/Revie%77s//DECISIONS/DECISIONS?q=//A%2F"
    const body = "{\"decision\":\"ok\"}"
    const request = StreamingRequestBody("http://localhost" + address, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      signal: controller.signal,
    })
    request.headers.set("content-length", String(Buffer.byteLength(body)))
    const response = yield* Effect.promise(() => app.fetch(request))
    expect(response.status).toBe(200)
    expect(yield* Effect.promise(() => response.text())).toBe([
      "DECISIONS", "desk", "POST", address, "http://localhost" + address, "//A/", "true", body,
    ].join("|"))
    controller.abort()
    expect(observedSignal?.aborted).toBe(true)
  })))

it.live("reads a streamed write once on a non-canonical path and enforces the size limit on read", () =>
  Effect.scoped(Effect.gen(function* () {
    const checks: Request[] = []
    const events: string[] = []
    let handlerCalls = 0
    const decide = HttpRouter.route("POST", "/api/reviews/:reviewId/decisions", (request) =>
      Effect.gen(function* () {
        handlerCalls += 1
        events.push("handler")
        const { params } = yield* HttpRouter.RouteContext
        const outcome = yield* request.text.pipe(Effect.match({
          onFailure: () => ({ ok: false, text: "" }),
          onSuccess: (text: string) => ({ ok: true, text }),
        }))
        events.push(outcome.ok ? "read-ok" : "read-failed")
        return outcome.ok
          ? HttpServerResponse.text(`${params.reviewId ?? ""}|${outcome.text}`)
          : HttpServerResponse.empty({ status: 413 })
      }))
    const app = yield* server(Layer.empty, [decide], 4, (request) => {
      checks.push(request)
      return Effect.succeed("desk" as const)
    }, true)
    yield* Effect.acquireRelease(
      Effect.sync(() => { vi.stubGlobal("Request", StreamingRequestBody) }),
      () => Effect.sync(() => { vi.unstubAllGlobals() }),
    )
    const address = "/api/Revie%77s//DECISIONS/DECISIONS?q=//A%2F"

    const streamRequest = (chunks: readonly string[]) => {
      let index = 0
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          events.push("pull")
          const chunk = chunks[index]
          index += 1
          if (chunk === undefined) controller.close()
          else controller.enqueue(new TextEncoder().encode(chunk))
        },
      }, { highWaterMark: 0 })
      return StreamingRequestBody("http://localhost" + address, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      })
    }

    checks.length = 0
    events.length = 0
    handlerCalls = 0
    const successRequest = streamRequest(["da", "ta"])
    expect(events).toEqual([])
    const successResponse = yield* Effect.promise(() => app.fetch(successRequest))
    expect(successResponse.status).toBe(200)
    expect(yield* Effect.promise(() => successResponse.text())).toBe("DECISIONS|data")
    expect(handlerCalls).toBe(1)
    expect(checks).toHaveLength(1)
    expect(checks[0]).toBe(successRequest)
    expect(events).toContain("handler")
    expect(events).toContain("read-ok")

    checks.length = 0
    events.length = 0
    handlerCalls = 0
    const overRequest = streamRequest(["sam", "ple"])
    expect(events).toEqual([])
    const overResponse = yield* Effect.promise(() => app.fetch(overRequest))
    expect(overResponse.status).toBe(413)
    expect(yield* Effect.promise(() => overResponse.text())).toBe("")
    expect(handlerCalls).toBe(1)
    expect(checks).toHaveLength(1)
    expect(checks[0]).toBe(overRequest)
    expect(events).toContain("handler")
    expect(events).toContain("read-failed")
  })))
