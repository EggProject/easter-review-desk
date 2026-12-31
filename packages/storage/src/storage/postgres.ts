import { storageSettings } from "../settings.ts"
import { BunServices } from "@effect/platform-bun"
import { PgClient, PgMigrator } from "@effect/sql-pg"
import { Effect, FileSystem, Layer, Path, Redacted, Schema } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import type { SqlError } from "effect/sql"
import { requireCollation } from "./collation.ts"
import { databaseFlags, type DatabaseConfig } from "./database.ts"
import { StoreMigrator } from "./migrator.ts"
import { postgresTypes } from "./postgres-types.ts"

export class DatabasePasswordUnreadable extends Schema.TaggedError<DatabasePasswordUnreadable>()("DatabasePasswordUnreadable", {
  key: Schema.String,
  path: Schema.String,
  reason: Schema.Literals(["unreadable", "empty"]),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return `--${this.key}: the password file ${this.path} is ${this.reason}`
  }
}

export class DatabaseUnavailable extends Schema.TaggedError<DatabaseUnavailable>()("DatabaseUnavailable", {
  host: Schema.String,
  port: Schema.Int,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `PostgreSQL is not reachable at ${this.host}:${String(this.port)}`
  }
}

// The postgres image reads its password file the same way: trailing line breaks are not part of it.
export const readPassword = Effect.fnUntraced(function* (path: string) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(path).pipe(Effect.mapError((cause) =>
    new DatabasePasswordUnreadable({ key: databaseFlags.passwordFile, path, reason: "unreadable", cause })))
  const password = text.replace(/[\r\n]+$/, "")
  if (password === "") return yield* new DatabasePasswordUnreadable({ key: databaseFlags.passwordFile, path, reason: "empty" })
  return Redacted.make(password)
})

const isConnectionError = (error: SqlError.SqlError) => error.reason._tag === "ConnectionError"

const migrator = Layer.effect(StoreMigrator, Effect.gen(function* () {
  const context = yield* Effect.context<PgClient.PgClient | FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner>()
  return StoreMigrator.of({ run: (options) => PgMigrator.run(options).pipe(Effect.provide(context)) })
}))

export const postgresStore = (database: DatabaseConfig) => Layer.unwrap(Effect.gen(function* () {
  const password = yield* readPassword(database.passwordFile)
  const client = PgClient.layer({
    host: database.host,
    port: database.port,
    database: database.database,
    username: database.user,
    password,
    maxConnections: storageSettings.fields.database.fields.postgres.fields.maxConnections.literal,
    types: postgresTypes(),
  })
  // The first statement opens the first connection: a refused or missing server fails here at once.
  const checked = Layer.effectDiscard(requireCollation.pipe(Effect.catchIf(
    (error) => error._tag === "SqlError" && isConnectionError(error),
    (cause) => Effect.fail(new DatabaseUnavailable({ host: database.host, port: database.port, cause })),
  )))
  return Layer.mergeAll(checked, migrator).pipe(Layer.provideMerge(client))
})).pipe(Layer.provide(BunServices.layer))
