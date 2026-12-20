import { runMain } from "../../src/runtime/run-main.ts"
import { Clock, Effect, Queue, Schema } from "effect"
import { TestClock } from "effect/testing"
import { runServerCommand } from "../../src/runtime/config.ts"
import { serve } from "../../src/runtime/serve.ts"

runMain(Effect.scoped(Effect.gen(function* () {
  const clock = yield* TestClock.make()
  const time = yield* Schema.decodeUnknownEffect(Schema.NumberFromString.pipe(Schema.decodeTo(Schema.Int)))(Bun.argv.at(-1))
  yield* clock.setTime(time)
  const messages = yield* Queue.unbounded<unknown>()
  const receive = (input: unknown) => { Queue.offerUnsafe(messages, input) }
  yield* Effect.acquireRelease(
    Effect.sync(() => process.on("message", receive)),
    () => Effect.sync(() => process.off("message", receive)),
  )
  const advance = Effect.gen(function* () {
    const target = yield* Schema.decodeUnknownEffect(Schema.Int)(yield* Queue.take(messages))
    const { sleeps: before } = clock.stateUnsafe()
    yield* clock.setTime(target)
    yield* Effect.sync(() => {
      const { sleeps, timestamp } = clock.stateUnsafe()
      process.send?.({ before: before.map(([at]) => at), after: sleeps.map(([at]) => at), timestamp })
    })
  })
  yield* runServerCommand(Bun.argv.slice(2, -1), (config) =>
    Effect.raceFirst(serve(config), Effect.forever(advance)).pipe(Effect.provideService(Clock.Clock, clock)))
})))
