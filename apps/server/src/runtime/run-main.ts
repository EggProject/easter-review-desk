import { BunRuntime } from "@effect/platform-bun"
import { Cause, Effect, Runtime } from "effect"
import { fixtureLogs } from "../config.ts"

// stdout carries the startup protocol. Report failures inside the stderr logger
// scope, before runMain restores its default logger for teardown.
export const runMain = <A, E>(program: Effect.Effect<A, E>) => {
  BunRuntime.runMain(program.pipe(
    Effect.tapCause((cause) => Cause.hasInterruptsOnly(cause) || !Runtime.getErrorReported(Cause.squash(cause))
      ? Effect.void : Effect.logError(cause)),
    Effect.provide(fixtureLogs),
  ), { disableErrorReporting: true })
}
