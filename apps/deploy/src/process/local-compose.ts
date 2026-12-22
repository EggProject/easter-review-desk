import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { acquireBuild, releaseBuild } from "../package/build-session.ts"
import { Report } from "../terminal/report.ts"
import { capture } from "./command.ts"

// Keep the operator's two service images, data and stack. Only the builder is temporary.
export const startLocal = Effect.fnUntraced(function* (files: readonly string[]) {
  const compose = (...args: string[]) => capture("docker", ["compose", ...files, ...args])
  yield* Effect.acquireUseRelease(acquireBuild([]),
    builder => compose("build", "--builder", builder),
    builder => releaseBuild([], builder))
  yield* compose("up", "-d", "--no-build", "--wait")
})

if (import.meta.main) {
  BunRuntime.runMain(startLocal(Bun.argv.slice(2)).pipe(
    Effect.provide(Layer.mergeAll(BunServices.layer, Report.forLanguage("en"))),
  ))
}
