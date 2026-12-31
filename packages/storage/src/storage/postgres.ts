import { storageSettings } from "../settings.ts"
import { BunServices } from "@effect/platform-bun"
import { PgClient } from "@effect/sql-pg"
import { Effect, FileSystem, Layer, Redacted, Schema } from "effect"
import { SqlClient, type SqlError } from "effect/sql"
import { requireCollation } from "./collation.ts"
import { databaseFlags, type DatabaseConfig } from "./database.ts"
import { adoptHistory, applyMigration, readHistory, recordDigest } from "./migration-history.ts"
import { validateRows, validateSchema } from "./validation.ts"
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

export const postgresMigrator = Layer.effect(StoreMigrator, Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const onConnection = Effect.provideService(SqlClient.SqlClient, sql)
  return StoreMigrator.of({
    // pg_get_indexdef and pg_get_triggerdef honour the caller's identifier quoting.
    transaction: program => sql.withTransaction(Effect.andThen(sql`SET LOCAL quote_all_identifiers TO off`, program)).pipe(
      Effect.provideService(SqlClient.BeginTransaction, "BEGIN ISOLATION LEVEL READ COMMITTED"),
    ),
    lock: sql`SELECT pg_advisory_xact_lock(hashtextextended('review_desk.migrations', 0))`.pipe(Effect.asVoid),
    read: readHistory.pipe(onConnection),
    validateSchema: version => validateSchema(version).pipe(onConnection),
    validateRows: (completed, verified) => validateRows(completed, verified).pipe(onConnection),
    adopt: (schema, entries) => adoptHistory(schema, entries).pipe(onConnection),
    apply: migration => applyMigration(migration).pipe(onConnection),
    record: digest => recordDigest(digest).pipe(onConnection),
  })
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
  return Layer.mergeAll(checked, postgresMigrator).pipe(Layer.provideMerge(client))
})).pipe(Layer.provide(BunServices.layer))
