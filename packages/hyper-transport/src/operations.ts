import { HttpRouter } from "effect/http"
import { Effect, Layer } from "effect"
import type { SubmissionPrincipal } from "@easter-review-desk/identity/principal"

export type Operation<R> = HttpRouter.Route<unknown, HttpRouter.Provided | SubmissionPrincipal | R>

export const collectOperations = Effect.fnUntraced(function* <A, E, R>(handlers: Layer.Layer<A, E, R>) {
  const operations: Operation<HttpRouter.Request.Only<"Requires", R>>[] = []
  const router = yield* HttpRouter.make
  const registry = HttpRouter.HttpRouter.of({
    ...router,
    addAll: (routes) => Effect.sync(() => { operations.push(...routes) }),
    add: () => Effect.die(new Error("Register complete routes with addAll")),
    prefixed: () => { throw new Error("Register complete paths without a router prefix") },
    addGlobalMiddleware: () => Effect.die(new Error("Register middleware on the Hyper application")),
  })
  yield* HttpRouter.toHttpEffect(handlers.pipe(Layer.provide(Layer.succeed(HttpRouter.HttpRouter, registry))))
  return operations
})
