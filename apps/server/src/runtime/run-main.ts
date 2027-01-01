import { BunRuntime } from "@effect/platform-bun"
import { MigrationFailure } from "@easter-review-desk/storage/storage"
import { Cause, Effect, Runtime } from "effect"
import { fixtureLogs } from "../settings.ts"

// stdout carries the startup protocol. Report failures inside the stderr logger
// scope, before runMain restores its default logger for teardown.
export const runMain = <A, E>(program: Effect.Effect<A, E>) => {
  BunRuntime.runMain(program.pipe(
    Effect.tapCause(cause => {
      const error = Cause.squash(cause)
      if (Cause.hasInterruptsOnly(cause) || !Runtime.getErrorReported(error)) return Effect.void
      if (error instanceof MigrationFailure) return Effect.sync(() => {
        console.error(JSON.stringify({ version: error.version, kind: error.reason ?? error.kind }))
      })
      return Effect.logError(cause)
    }),
    Effect.provide(fixtureLogs),
  ), { disableErrorReporting: true })
}
