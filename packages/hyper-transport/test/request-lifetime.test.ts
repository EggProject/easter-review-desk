import { server } from "@easter-review-desk/hyper-transport/server"
import { expect, it } from "@effect/vitest"
import { Context, Deferred, Effect, Exit, Fiber, Layer, Scope, Stream } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"

class Store extends Context.Service<Store, string>()("transport/test/Store") {}

it.live("refuses new requests and drains streams, writes and request cleanup before releasing services", () =>
  Effect.scoped(Effect.gen(function* () {
    const order: string[] = []
    const record = (event: string) => Effect.sync(() => { order.push(event) })
    const writeStarted = yield* Deferred.make<undefined>()
    const releaseWrite = yield* Deferred.make<undefined>()
    const closing = yield* Deferred.make<undefined>()
    const releaseCleanup = yield* Deferred.make<undefined>()
    const store = Layer.effect(Store, Effect.acquireRelease(Effect.succeed("stored"), () =>
      record("store closed").pipe(Effect.andThen(Deferred.succeed(closing, undefined)))))
    const write = HttpRouter.route("POST", "/save", Effect.gen(function* () {
      const result = yield* Store
      yield* Effect.addFinalizer(() => record("write cleaned"))
      yield* Deferred.succeed(writeStarted, undefined)
      yield* Deferred.await(releaseWrite)
      yield* record("committed")
      return HttpServerResponse.text(result)
    }))
    const events = HttpRouter.route("GET", "/events", Effect.gen(function* () {
      yield* Effect.addFinalizer(() => Effect.gen(function* () {
        yield* record("stream closing")
        yield* Deferred.succeed(closing, undefined)
        yield* Deferred.await(releaseCleanup)
        yield* record("stream cleaned")
      }))
      return HttpServerResponse.stream(Stream.make(Uint8Array.of(42)).pipe(Stream.concat(Stream.never)))
    }))
    const scope = yield* Effect.acquireRelease(Scope.make(), (scope, exit) => Scope.close(scope, exit))
    const app = yield* Scope.provide(scope)(server(store, [events, write], Number.MAX_SAFE_INTEGER,
      () => Effect.succeed("desk" as const), true))
    const stream = yield* Effect.promise(() => app.fetch(new Request("http://localhost/events")))
    if (!stream.body) throw new Error("Missing event stream")
    const reader = stream.body.getReader()
    yield* Effect.addFinalizer(() => Effect.promise(() => reader.cancel()))
    yield* Effect.addFinalizer(() => Deferred.succeed(releaseCleanup, undefined))
    yield* Effect.addFinalizer(() => Deferred.succeed(releaseWrite, undefined))
    expect((yield* Effect.promise(() => reader.read())).value).toEqual(Uint8Array.of(42))
    const pending = app.fetch(new Request("http://localhost/save", { method: "POST" }))
    yield* Deferred.await(writeStarted)
    const stop = yield* Effect.forkChild(Scope.close(scope, Exit.void))
    yield* Deferred.await(closing)
    expect(order).toEqual(["stream closing"])
    const later = yield* Effect.promise(() => app.fetch(new Request("http://localhost/events")))
    expect(later.status).toBe(503)
    yield* Deferred.succeed(releaseWrite, undefined)
    const response = yield* Effect.promise(() => pending)
    expect(yield* Effect.promise(() => response.text())).toBe("stored")
    expect(order).toEqual(["stream closing", "committed", "write cleaned"])
    yield* Deferred.succeed(releaseCleanup, undefined)
    yield* Fiber.join(stop)
    expect((yield* Effect.promise(() => reader.read())).done).toBe(true)
    expect(order).toEqual(["stream closing", "committed", "write cleaned", "stream cleaned", "store closed"])
  })))
