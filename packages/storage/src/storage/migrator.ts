import { Context, Effect } from "effect"
import { Migrator, type SqlClient, type SqlError } from "effect/sql"
import { checkHistory, historyDigest, invalidHistory, MigrationFailure, type History, type HistoryEntry } from "./history.ts"
import { matchesRelease, releasedCount, type MigrationTarget, type ReleasedMigration } from "./release.ts"

export interface Migration {
  readonly id: number
  readonly name: string
  readonly run: Effect.Effect<void, unknown, SqlClient.SqlClient>
}

type Operation<A> = Effect.Effect<A, Migrator.MigrationError | SqlError.SqlError>

export class StoreMigrator extends Context.Service<StoreMigrator, {
  readonly transaction: <A>(program: Operation<A>) => Operation<A>
  readonly lock: Operation<void>
  readonly read: Operation<History>
  readonly validateSchema: (version: number) => Operation<void>
  readonly validateRows: (completed: readonly ReleasedMigration[], verified: number | "legacy") => Operation<void>
  readonly adopt: (schema: "legacy" | "empty", entries: readonly HistoryEntry[]) => Operation<void>
  readonly apply: (migration: ReleasedMigration) => Effect.Effect<HistoryEntry, unknown>
  readonly record: (digest: string) => Operation<void>
}>()("server/storage/StoreMigrator") {}

export const migrate = Effect.fn("migrate")(function* (
  requested: readonly ReleasedMigration[], target: MigrationTarget = "prefix",
) {
  const migrations = [...requested]
  for (const [position, step] of migrations.entries()) {
    if (!matchesRelease(step, position, target)) {
      return yield* invalidHistory(`Invalid release at migration ${String(position + 1)}`, position + 1)
    }
  }
  if (migrations.length === 0 || (target !== "prefix" && migrations.length !== releasedCount)) {
    return yield* invalidHistory("Incomplete migration release")
  }
  const store = yield* StoreMigrator
  return yield* store.transaction(Effect.gen(function* () {
    yield* store.lock
    const history = yield* store.read
    const adopted = checkHistory(history, migrations)
    if (typeof adopted !== "number") return yield* adopted
    const completed = history.entries.length
    yield* store.validateSchema(completed)
    yield* store.validateRows(migrations.slice(0, completed), history.schema === "legacy" ? "legacy" : completed)
    if (history.schema !== "current") yield* store.adopt(history.schema, history.entries)
    const entries = [...history.entries]
    const pending = migrations.slice(completed)
    for (const migration of pending) {
      const failed = (cause: unknown) => new MigrationFailure(migration.id, {
        kind: cause instanceof Migrator.MigrationError ? cause.kind : "Failed",
        message: `Migration ${String(migration.id)} (${migration.name}) failed`, cause,
      })
      const entry = yield* store.apply(migration).pipe(
        Effect.mapError(failed), Effect.catchDefect(cause => Effect.fail(failed(cause))),
      )
      entries.push(entry)
    }
    if (pending.length) yield* store.record(historyDigest(adopted, entries))
    if (history.schema !== "current" || pending.length) {
      const current = yield* store.read
      if (current.schema !== "current" || current.entries.length !== migrations.length ||
        checkHistory(current, migrations) !== adopted || current.metadata.digest !== historyDigest(adopted, entries)) {
        return yield* invalidHistory("Incomplete migration history before commit")
      }
      yield* store.validateSchema(migrations.length)
      yield* store.validateRows(migrations, completed)
    }
    return pending.map(({ id, name }) => [id, name] as const)
  }))
})
