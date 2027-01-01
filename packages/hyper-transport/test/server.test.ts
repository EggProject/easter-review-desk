import { SubmissionPrincipal } from "@easter-review-desk/identity/principal"
import { expect, it } from "@effect/vitest"
import { Context, Effect, Layer } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import { server } from "@easter-review-desk/hyper-transport/server"

class Prefix extends Context.Service<Prefix, string>()("transport/test/Prefix") {}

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
