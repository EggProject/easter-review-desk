import { Deferred, Effect } from "effect"

// Stands for the seconds that one step on a large picture, archive or video takes.
export const makeHeldStep = Effect.gen(function* () {
  const started = yield* Deferred.make<undefined>()
  const released = yield* Deferred.make<undefined>()
  const log: string[] = []
  return {
    log,
    started: Deferred.await(started),
    release: Deferred.succeed(released, undefined),
    hold: <A, E, R>(step: Effect.Effect<A, E, R>) => Deferred.succeed(started, undefined).pipe(
      Effect.andThen(Deferred.await(released)),
      Effect.andThen(step),
      Effect.tap(() => Effect.sync(() => { log.push("held step ended") })),
    ),
  }
})
