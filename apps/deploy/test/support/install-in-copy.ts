import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { scenario, sequence, signIn } from "./deploy-run.ts"

// Process entry point in the temporary checkout. The installer derives both roots from import.meta.url.
const { dsm, run } = scenario({ answers: [...signIn, "", ""] })
BunRuntime.runMain(run.pipe(
  Effect.provide(TestClock.layer()),
  Effect.tap(() => Effect.sync(() => {
    if (!sequence(dsm).includes("upload nas.env")) throw new Error("The fake DSM did not receive the installed settings")
  })),
))
