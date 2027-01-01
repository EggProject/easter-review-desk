import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { Effect, FileSystem } from "effect"
import type { SqlClient } from "effect/sql"

// Publication masks interruption across commit and the event. Reopen just
// the transaction body. A failed COMMIT can have an unknown outcome, so
// files are removed only if the body itself failed or was interrupted.
export const writeTransaction = <A, E, R>(
  sql: SqlClient.SqlClient, write: Effect.Effect<A, E, R>,
  discard: () => Effect.Effect<void> = () => Effect.void,
) => sql.withTransaction(Effect.interruptible(write).pipe(Effect.onError(discard)))

interface MediaDirectory {
  readonly staged: string
  readonly destination: string
}

export const writeWithMedia = <A, E, R>(
  sql: SqlClient.SqlClient, directory: MediaDirectory | undefined, write: Effect.Effect<A, E, R>,
) => {
  if (!directory) return writeTransaction(sql, write)
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const finalizer = yield* MediaFinalizer
    let moved = false
    const publish = finalizer.finalize(directory.staged, directory.destination).pipe(
      Effect.tap(() => Effect.sync(() => { moved = true })),
      Effect.uninterruptible,
    )
    return yield* writeTransaction(sql, write.pipe(Effect.tap(() => publish)), () => moved
      ? fs.remove(directory.destination, { recursive: true, force: true }).pipe(Effect.orDie)
      : Effect.void)
  })
}
