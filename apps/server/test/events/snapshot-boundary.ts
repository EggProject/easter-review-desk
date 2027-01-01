import { Deferred, Effect } from "effect"
import { SqlClient } from "effect/sql"

export interface SnapshotBoundary {
  readonly client: SqlClient.SqlClient
  readonly snapshotStarted: Effect.Effect<void>
  readonly nextTransactionRequested: Effect.Effect<void>
  readonly release: Effect.Effect<void>
}

export const withSnapshotBoundary = <A, E, R>(
  use: (boundary: SnapshotBoundary) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R | SqlClient.SqlClient> => Effect.gen(function* () {
  const base = yield* SqlClient.SqlClient
  const snapshotStarted = yield* Deferred.make<undefined>()
  const nextTransactionRequested = yield* Deferred.make<undefined>()
  const releaseSnapshot = yield* Deferred.make<undefined>()
  const release = Deferred.succeed(releaseSnapshot, undefined).pipe(Effect.asVoid)
  let held = false
  const withTransaction = <R2, E2, A2>(effect: Effect.Effect<A2, E2, R2>) => {
    if (!held) {
      held = true
      return Deferred.succeed(snapshotStarted, undefined).pipe(
        Effect.andThen(Deferred.await(releaseSnapshot)),
        Effect.andThen(base.withTransaction(effect)),
      )
    }
    if (!Deferred.isDoneUnsafe(releaseSnapshot)) {
      Deferred.doneUnsafe(nextTransactionRequested, Effect.succeed(undefined))
    }
    return base.withTransaction(effect)
  }
  const client = new Proxy(base, {
    get(target, property, receiver): unknown {
      if (property === "withTransaction") return withTransaction
      return Reflect.get(target, property, receiver)
    },
  })
  return yield* use({
    client,
    snapshotStarted: Deferred.await(snapshotStarted),
    nextTransactionRequested: Deferred.await(nextTransactionRequested),
    release,
  }).pipe(Effect.ensuring(release))
})
