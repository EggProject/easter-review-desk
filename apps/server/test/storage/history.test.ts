import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { restoreArchivedBatch } from "@easter-review-desk/review-operations/batch-archive"
import { archiveChecksum } from "@easter-review-desk/review-operations/batch-archive-checksum"
import { reviewMigrations } from "@easter-review-desk/storage/migrations"
import { migrate } from "@easter-review-desk/storage/storage"
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../src/runtime/store.ts"
import { expectRefusal } from "./migration-fixtures.ts"

const pending = migrate(migrations.slice(0, 11))
const history = "Unexpected migration history schema"
const malformed = "Malformed migration history"
const altered = "The recorded migration history or adoption boundary changed"
const boundary = "Invalid migration adoption boundary"
const checksum = "Invalid checksum for migration 2 (lifecycle)"

const corruptions = [
  ["missing metadata", malformed, "DELETE FROM desk_migration_history"],
  ["missing boundary", history, "ALTER TABLE desk_migration_history DROP COLUMN adopted"],
  ["negative boundary", boundary, "UPDATE desk_migration_history SET adopted = -1"],
  ["future boundary", boundary, "UPDATE desk_migration_history SET adopted = 12"],
  ["moved boundary", altered, "UPDATE desk_migration_history SET adopted = 1",
    "UPDATE effect_sql_migrations SET checksum = NULL WHERE migration_id = 1"],
  ["missing history table", history, "DROP TABLE desk_migration_history"],
  ["unexpected rewrite rule", history, "CREATE RULE ignore_history AS ON DELETE TO effect_sql_migrations DO INSTEAD NOTHING"],
  ["removed metadata and checksum", history, "DROP TABLE desk_migration_history",
    "ALTER TABLE effect_sql_migrations DROP COLUMN checksum"],
  ["invalid identifier", "Unexpected migration at position 1", "UPDATE effect_sql_migrations SET migration_id = 0 WHERE migration_id = 1"],
  ["renamed step", "Unexpected migration at position 2", "UPDATE effect_sql_migrations SET name = 'private' WHERE migration_id = 2"],
  ["wrong order", "Unexpected migration at position 1",
    "UPDATE effect_sql_migrations SET created_at = created_at - interval '1 day' WHERE migration_id = 2"],
  ["gap", "Unexpected migration at position 6", "DELETE FROM effect_sql_migrations WHERE migration_id = 6"],
  ["lost tail", altered, "DELETE FROM effect_sql_migrations WHERE migration_id = 11"],
  ["duplicate", history, "ALTER TABLE effect_sql_migrations DROP CONSTRAINT effect_sql_migrations_pkey",
    "INSERT INTO effect_sql_migrations SELECT * FROM effect_sql_migrations WHERE migration_id = 2"],
  ["unknown step", "Unexpected migration at position 12",
    "INSERT INTO effect_sql_migrations (migration_id, name) VALUES (99, 'unknown')"],
  ["missing checksum", checksum, "UPDATE effect_sql_migrations SET checksum = NULL WHERE migration_id = 2"],
  ["changed checksum", checksum, "UPDATE effect_sql_migrations SET checksum = repeat('0', 64) WHERE migration_id = 2"],
  ["modified execution time", altered, "UPDATE effect_sql_migrations SET created_at = created_at - interval '1 day'"],
  ["read-only trigger function", "Unexpected schema after migration 11", "ALTER FUNCTION follow_task_on_decision() IMMUTABLE"],
] as const

it.live.each(corruptions)("stops before the pending step and listener on %s", ([, reason, ...statements]) =>
  expectRefusal(Effect.gen(function* () {
    yield* pending
    const sql = yield* SqlClient.SqlClient
    for (const statement of statements) yield* sql.unsafe(statement)
  }), reason))

it.live("rejects a changed migration implementation even when its name, number and digest are copied", () =>
  expectRefusal(pending, "Invalid release at migration 2", migrations.map(step =>
    step.id === 2 ? { ...step, run: Effect.die("Changed step must not run") } : step)))

it.live("rejects a change in the issued batch restoration source before serving a migrated store", () => {
  const source = readFileSync(new URL(import.meta.resolve("@easter-review-desk/review-operations/batch-archive")))
  const modified = createHash("sha256").update(source).update("\nthrow new Error('modified')").digest("hex")
  return expectRefusal(pending, "Invalid release at migration 11", reviewMigrations(restoreArchivedBatch, modified))
})

it.live("rejects a substituted batch restoration function with the issued checksum", () =>
  expectRefusal(pending, "Invalid release at migration 11",
    reviewMigrations(() => Effect.die("Changed restoration must not run"), archiveChecksum())))

it.live("rejects a truncated release before treating the first eleven steps as a complete startup", () =>
  expectRefusal(pending, "Incomplete migration release", migrations.slice(0, 11)))

it.live("never reuses number twelve", () =>
  expectRefusal(pending, "Invalid release at migration 13", [...migrations.slice(0, 12), ...migrations.slice(11)]))

it.live.each([null, "0".repeat(64)])("refuses a missing or substituted theme checksum %s before serving", value =>
  expectRefusal(Effect.gen(function* () {
    yield* migrate(migrations)
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE effect_sql_migrations SET checksum = ${value} WHERE migration_id = 15`
  }), "Invalid checksum for migration 15 (eggproject-theme)"))

it.live("refuses to start without the theme migration on a fourteen-step store", () =>
  expectRefusal(migrate(migrations.slice(0, 14)), "Incomplete migration release", migrations.slice(0, 14)))

it.live("rejects a substitute theme conversion with the original checksum", () =>
  expectRefusal(migrate(migrations.slice(0, 14)), "Invalid release at migration 15", migrations.map(step =>
    step.id === 15 ? { ...step, run: Effect.die("Changed step must not run") } : step)))

it.live("rejects a changed connection table before starting authentication", () =>
  expectRefusal(Effect.gen(function* () {
    yield* migrate(migrations)
    const sql = yield* SqlClient.SqlClient
    yield* sql`ALTER TABLE extension_connection ADD COLUMN token TEXT`
  }), "Unexpected schema after migration 16 (extension-connection)"))

it.live("refuses a connection migration whose checksum no longer matches the release", () =>
  expectRefusal(Effect.gen(function* () {
    yield* migrate(migrations)
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE effect_sql_migrations SET checksum = NULL WHERE migration_id = 16`
  }), "Invalid checksum for migration 16 (extension-connection)"))
