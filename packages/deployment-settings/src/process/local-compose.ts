import { Effect } from "effect"
import type { LocalBuilder } from "../deploy/operations.ts"
import { capture } from "./command.ts"

// Keep the operator's two service images, data and stack. Only the builder is temporary.
export const startLocal = Effect.fnUntraced(function* ({ acquireBuild, releaseBuild }: LocalBuilder, files: readonly string[]) {
  const compose = (...args: string[]) => capture("docker", ["compose", ...files, ...args])
  yield* Effect.acquireUseRelease(acquireBuild([]),
    builder => compose("build", "--builder", builder),
    builder => releaseBuild([], builder))
  yield* compose("up", "-d", "--no-build", "--wait")
})
