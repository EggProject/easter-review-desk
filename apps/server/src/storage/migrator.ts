import { Context, Effect } from "effect"
import { Migrator, SqlClient, type SqlError } from "effect/sql"

export interface Migration {
  readonly id: number
  readonly name: string
  readonly run: Effect.Effect<void, unknown, SqlClient.SqlClient>
}

// The migrator of the open database: each driver package brings its own.
export class StoreMigrator extends Context.Service<StoreMigrator, {
  readonly run: (options: Migrator.MigratorOptions) => Effect.Effect<
    ReadonlyArray<readonly [id: number, name: string]>,
    Migrator.MigrationError | SqlError.SqlError,
    SqlClient.SqlClient
  >
}>()("server/storage/StoreMigrator") {}

export const migrate = (migrations: ReadonlyArray<Migration>) => {
  for (let index = 0; index < migrations.length; index++) {
    const migration = migrations[index]
    const previous = migrations[index - 1]
    if (migration === undefined || !Number.isSafeInteger(migration.id) || migration.id <= 0 || !migration.name || (previous !== undefined && migration.id <= previous.id)) {
      return Effect.fail(new Migrator.MigrationError({ kind: "BadState", message: "Migrations must have names and strictly increasing positive ids" }))
    }
  }
  return Effect.gen(function* () {
    const migrator = yield* StoreMigrator
    return yield* migrator.run({
      loader: Effect.succeed(migrations.map((migration): Migrator.ResolvedMigration => [migration.id, migration.name, Effect.succeed(migration.run)])),
    })
  })
}
