import { BunRuntime } from "@effect/platform-bun"
import { Clock, Effect, Schema } from "effect"
import { TestClock } from "effect/testing"
import { readConfig } from "../../src/runtime/config.ts"
import { serve } from "../../src/runtime/serve.ts"

BunRuntime.runMain(Effect.scoped(Effect.gen(function* () {
  const clock = yield* TestClock.make()
  const time = yield* Schema.decodeUnknownEffect(Schema.NumberFromString)(Bun.argv.at(-1))
  yield* clock.setTime(time)
  process.on("message", (input: unknown) => {
    const target = Schema.decodeUnknownSync(Schema.Int)(input)
    const { sleeps: before } = clock.stateUnsafe()
    void Effect.runPromise(clock.setTime(target)).then(() => {
      const { sleeps, timestamp } = clock.stateUnsafe()
      process.send?.({ before: before.map(([at]) => at), after: sleeps.map(([at]) => at), timestamp })
    })
  })
  const config = yield* readConfig(Bun.argv.slice(2, -1))
  yield* serve(config).pipe(Effect.provideService(Clock.Clock, clock))
})))
