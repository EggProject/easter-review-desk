import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"

export const tempFolder = Effect.acquireRelease(
  Effect.tryPromise(() => mkdtemp(join(tmpdir(), "review-desk-"))),
  (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
)

export const withFreshFolder = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.flatMap(tempFolder, use))
