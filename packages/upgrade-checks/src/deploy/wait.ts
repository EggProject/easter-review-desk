import { Duration, Effect, Option, Ref, Schedule, Schema } from "effect"
import { say } from "@easter-review-desk/deployment-settings/deployment-settings"

export class WaitLimitExceeded extends Schema.TaggedError<WaitLimitExceeded>()("WaitLimitExceeded", {
  what: Schema.String,
  attempts: Schema.Number,
}) {
  override get message() {
    return `${this.what}: ${String(this.attempts)} lekérdezés után sem teljesült (a határ az apps/deploy/config.json waits beállítása)`
  }
}

class Pending extends Schema.TaggedError<Pending>()("Pending", {}) {}

export interface WaitLimits {
  readonly intervalMs: number
  readonly attempts: number
}

// The DSM sends no event for a finished import or a started project: only repeated queries tell.
// The interval and the number of queries come from the waits section of the package settings.
export const waitFor = <A, E, R>(what: string, limits: WaitLimits, probe: Effect.Effect<Option.Option<A>, E, R>) =>
  Effect.gen(function* () {
    const attempt = yield* Ref.make(0)
    return yield* probe.pipe(
      Effect.flatMap(Option.match({ onNone: () => Effect.fail(new Pending()), onSome: Effect.succeed })),
      Effect.tapError((error) => error instanceof Pending
        ? Ref.updateAndGet(attempt, (n) => n + 1).pipe(Effect.flatMap((n) => say(`  várakozás: ${what}, ${String(n)}. lekérdezés`)))
        : Effect.void),
      Effect.retry({
        schedule: Schedule.spaced(Duration.millis(limits.intervalMs)),
        times: limits.attempts - 1,
        while: (error) => error instanceof Pending,
      }),
      Effect.catchIf((error) => error instanceof Pending, () => Effect.fail(new WaitLimitExceeded({ what, attempts: limits.attempts }))),
    )
  })
