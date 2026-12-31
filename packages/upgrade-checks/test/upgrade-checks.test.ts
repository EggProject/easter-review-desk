import { expect, it } from "@effect/vitest"
import { Effect, Fiber, Option } from "effect"
import { TestClock } from "effect/testing"
import { Report } from "@easter-review-desk/deployment-settings/deployment-settings"
import { DsmRefused, upgradeChecks, waitFor } from "@easter-review-desk/upgrade-checks/upgrade-checks"

const report = Report.of({ line: () => Effect.void, problem: () => Effect.void })
const limits = { attempts: 2, intervalMs: 500 }

it.effect("allows a project to reach the running state on the last scheduled check", () => Effect.gen(function* () {
  let attempts = 0
  const probe = Effect.sync(() => ++attempts === 2 ? Option.some("running") : Option.none())
  const fiber = yield* Effect.forkChild(waitFor("project", limits, probe).pipe(Effect.provideService(Report, report)))
  yield* TestClock.adjust(499)
  expect(attempts).toBe(1)
  yield* TestClock.adjust(1)
  expect(yield* Fiber.join(fiber)).toBe("running")
  expect(attempts).toBe(2)
}))

it.effect("fails after the configured number of pending checks", () => Effect.gen(function* () {
  const pending = waitFor("image", limits, Effect.succeed(Option.none())).pipe(Effect.provideService(Report, report))
  const fiber = yield* Effect.forkChild(Effect.flip(pending))
  yield* TestClock.adjust(limits.intervalMs)
  expect(yield* Fiber.join(fiber)).toMatchObject({ _tag: "WaitLimitExceeded", what: "image", attempts: 2 })
}))

it("requests a new session only for the DSM session expiry codes", () => {
  for (const code of [106, 107, 119]) expect(upgradeChecks.sessionExpired(new DsmRefused({ step: "read", code }))).toBe(true)
  for (const other of [new Error("106"), new DsmRefused({ step: "read" }), new DsmRefused({ step: "read", code: 400 })]) {
    expect(upgradeChecks.sessionExpired(other)).toBe(false)
  }
})
