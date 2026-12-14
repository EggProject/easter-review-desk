import { readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { Clock, Effect, Fiber, Ref } from "effect"
import { TestClock } from "effect/testing"

it.effect("runs at the recorded instant only after the clock advances", () =>
  Effect.gen(function* () {
    const instant = Number(yield* Effect.promise(() => readFile(new URL("../../fixtures/core/instant.txt", import.meta.url), "utf8")))
    expect(Number.isSafeInteger(instant) && instant > 0).toBe(true)
    const observed = yield* Ref.make<number | null>(null)
    const fiber = yield* Effect.forkChild(Clock.currentTimeMillis.pipe(
      Effect.flatMap((time) => Ref.set(observed, time)),
      Effect.delay(instant),
    ), { startImmediately: true })
    expect(yield* Ref.get(observed)).toBeNull()
    yield* TestClock.adjust(instant)
    yield* Fiber.join(fiber)
    expect(yield* Ref.get(observed)).toBe(instant)
  }))
