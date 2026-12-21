import { Effect, Fiber } from "effect"
import { TestClock as Clock } from "effect/testing"

// Keep the shared server entry and its clock protocol. Notify the parent
// only after the actual test clock has registered the pending operation.
export const TestClock = {
  make: () => Effect.map(Clock.make(), (clock) => ({
    ...clock,
    sleep: (duration: Parameters<typeof clock.sleep>[0]) => Effect.gen(function* () {
      const sleeper = yield* clock.sleep(duration).pipe(Effect.forkChild({ startImmediately: true }))
      process.send?.({ pending: clock.stateUnsafe().sleeps.map(([at]) => at) })
      yield* Fiber.join(sleeper)
    }),
  })),
}
