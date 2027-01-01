import { Context, Effect, Layer, RcMap, Semaphore } from "effect"

export class ReviewWrites extends Context.Service<ReviewWrites, {
  readonly run: <A, E, R>(reviewId: string | undefined, write: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
}>()("@easter-review-desk/hyper-transport/ReviewWrites") {
  static readonly layer = Layer.effect(ReviewWrites, Effect.gen(function* () {
    const locks = yield* RcMap.make<string, Semaphore.Semaphore, never, never>({ lookup: () => Semaphore.make(1) })
    return ReviewWrites.of({
      run: (reviewId, write) => reviewId === undefined ? write : Effect.scoped(
        Effect.flatMap(RcMap.get(locks, reviewId), (lock) => lock.withPermit(write)),
      ),
    })
  }))
}

export class RequestAccess extends Context.Service<RequestAccess, (
  request: Request,
) => Effect.Effect<"desk" | "extension" | Response>>()("@easter-review-desk/hyper-transport/RequestAccess") {}
