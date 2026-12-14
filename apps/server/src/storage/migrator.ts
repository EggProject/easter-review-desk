import { SqliteMigrator } from "@effect/sql-sqlite-bun"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export interface Migration {
  readonly id: number
  readonly name: string
  readonly run: Effect.Effect<void, unknown, SqlClient.SqlClient>
}

export const migrate = (migrations: ReadonlyArray<Migration>) => {
  for (let index = 0; index < migrations.length; index++) {
    const migration = migrations[index]
    const previous = migrations[index - 1]
    if (migration === undefined || !Number.isSafeInteger(migration.id) || migration.id <= 0 || !migration.name || (previous !== undefined && migration.id <= previous.id)) {
      return Effect.fail(new SqliteMigrator.MigrationError({ kind: "BadState", message: "Migrations must have names and strictly increasing positive ids" }))
    }
  }
  return SqliteMigrator.run({
    loader: Effect.succeed(migrations.map((migration) => [migration.id, migration.name, Effect.succeed(migration.run)] as const)),
  })
}
