import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { historyDigest, historyEntry, invalidHistory, metadata, type HistoryEntry } from "./history.ts"
import type { ReleasedMigration } from "./release.ts"
import { schemaChecksum } from "./schema.ts"

const historySchemas = new Map<string, "empty" | "legacy" | "current">([
  ["4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945", "empty"],
  ["30c828cbeab386520fc430e36186dc87dfabbff1ff93ef3dde0b831fa57aa96e", "legacy"],
  ["b39581ee1a1ccbf82926ba109a8217edca52c84a2231fa72d009754458089f2b", "current"],
])

const readEntries = Schema.decodeUnknownEffect(Schema.Array(historyEntry))
const readMetadata = Schema.decodeUnknownEffect(Schema.Tuple([metadata]))
const readInserted = Schema.decodeUnknownEffect(Schema.Tuple([historyEntry]))
const malformed = () => invalidHistory("Malformed migration history")

export const readHistory = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const signature = yield* schemaChecksum(["effect_sql_migrations", "desk_migration_history"])
  const schema = historySchemas.get(signature)
  if (schema === undefined) return yield* invalidHistory("Unexpected migration history schema")
  if (schema === "empty") return { schema, entries: [] } as const
  const checksum = schema === "current" ? sql`checksum` : sql`NULL::text AS checksum`
  // Effect's original history orders versions by id. Its clock could move backwards.
  // Only entries written after adoption have a monotonic timestamp guarantee.
  const order = schema === "legacy" ? sql`migration_id` : sql`
    CASE WHEN migration_id > (SELECT adopted FROM desk_migration_history) THEN created_at END NULLS FIRST, migration_id`
  const rows = yield* sql`SELECT migration_id AS id, name,
    CASE WHEN isfinite(created_at) THEN extract(epoch FROM created_at)::text END AS created,
    ${checksum} FROM effect_sql_migrations ORDER BY ${order}`
  const entries = yield* readEntries(rows).pipe(Effect.mapError(malformed))
  if (schema === "legacy") return { schema, entries } as const
  const [record] = yield* readMetadata(yield* sql`SELECT version, adopted, digest FROM desk_migration_history`)
    .pipe(Effect.mapError(malformed))
  return { schema, entries, metadata: record } as const
})

export const adoptHistory = Effect.fnUntraced(function* (schema: "empty" | "legacy", entries: readonly HistoryEntry[]) {
  const sql = yield* SqlClient.SqlClient
  if (schema === "empty") {
    yield* sql`CREATE TABLE effect_sql_migrations (
      migration_id INTEGER PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), name TEXT NOT NULL, checksum TEXT)`
  } else {
    yield* sql`ALTER TABLE effect_sql_migrations ADD COLUMN checksum TEXT`
  }
  yield* sql`CREATE TABLE desk_migration_history (
    version INTEGER PRIMARY KEY CHECK (version = 1), adopted INTEGER NOT NULL, digest TEXT NOT NULL)`
  yield* sql`INSERT INTO desk_migration_history VALUES (1, ${entries.length}, ${historyDigest(entries.length, entries)})`
})

export const applyMigration = Effect.fnUntraced(function* (migration: ReleasedMigration) {
  const sql = yield* SqlClient.SqlClient
  yield* migration.run
  // A waiting transaction may have started before the previous writer committed.
  const rows = yield* sql`INSERT INTO effect_sql_migrations (migration_id, name, checksum, created_at)
    VALUES (${migration.id}, ${migration.name}, ${migration.checksum},
      GREATEST(clock_timestamp(), (SELECT max(created_at) FROM effect_sql_migrations)))
    RETURNING migration_id AS id, name, extract(epoch FROM created_at)::text AS created, checksum`
  const [entry] = yield* readInserted(rows).pipe(Effect.mapError(malformed))
  return entry
})

export const recordDigest = (digest: string) => Effect.flatMap(SqlClient.SqlClient, sql =>
  sql`UPDATE desk_migration_history SET digest = ${digest} WHERE version = 1`.pipe(Effect.asVoid))
