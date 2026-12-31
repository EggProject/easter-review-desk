import { createHash } from "node:crypto"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

const rows = Schema.NonEmptyArray(Schema.Record(Schema.String, Schema.Json))
const permission = Schema.Struct({
  referenceId: Schema.NonEmptyString, name: Schema.NonEmptyString, enabled: Schema.Boolean,
  rateLimitEnabled: Schema.Boolean, permissions: Schema.NullOr(Schema.String),
})
export const Records = Schema.Struct({
  release: Schema.Struct({
    tag: Schema.Literal("v0.61.0"), commit: Schema.Literal("07b2b301eaaa2378a0a09186f944762f517b1268"),
    openapiBlob: Schema.Literal("dcb59f5d7a8c2019d8d4fa3c6c983ddc6110ea92"),
    effect: Schema.Literal("4.2.1"), betterAuth: Schema.Literal("1.7.31"), pglite: Schema.Literal("0.5.17"),
  }),
  schema: Schema.NonEmptyArray(Schema.NonEmptyString),
  history: Schema.NonEmptyArray(Schema.Struct({
    migration_id: Schema.Int, name: Schema.NonEmptyString, created_at: Schema.NonEmptyString,
  })),
  permissions: Schema.NonEmptyArray(permission),
  rows: Schema.Struct({
    user: rows, account: rows, apikey: rows, desk_attempt: rows, review_identity: rows, review_round: rows,
    review_lifecycle: rows, review_decision: rows, review_intake: rows, review_mark: rows, submission: rows,
  }),
})

// Only execute the DDL measured on the tagged PostgreSQL fixture, inside a fresh test database.
export const restoreRecords = Effect.fnUntraced(function* (records: typeof Records.Type) {
  const sql = yield* SqlClient.SqlClient
  const digest = createHash("sha256").update(JSON.stringify(records.schema)).digest("hex")
  if (digest !== "f890293d07cb30603b850c2904c5af60ace40a1b7c968e2615d269b1d0c8a66f") {
    return yield* Effect.die(new Error("Unexpected v0.61.0 PostgreSQL schema"))
  }
  for (const statement of records.schema) yield* sql.unsafe(statement)
  yield* sql`INSERT INTO effect_sql_migrations ${sql.insert(records.history)}`
  for (const [table, entries] of Object.entries(records.rows)) {
    yield* sql`INSERT INTO ${sql(table)} ${sql.insert(entries)}`
  }
})

export const releasePermissions = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  return yield* sql`SELECT "referenceId", name, enabled, "rateLimitEnabled", permissions FROM apikey ORDER BY name`
})

export const releaseSchema = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  // Primary and unique constraints create their own indexes. Foreign keys depend on those constraints.
  const statements = yield* sql<{ statement: string }>`
    SELECT statement FROM (
      SELECT 1 AS step, format('CREATE TABLE %I (%s)', table_name,
        string_agg(format('%I %s%s%s', column_name, data_type,
          CASE WHEN is_nullable = 'NO' THEN ' NOT NULL' ELSE '' END,
          COALESCE(' DEFAULT ' || column_default, '')), ', ' ORDER BY ordinal_position)) AS statement
      FROM information_schema.columns JOIN information_schema.tables USING (table_catalog, table_schema, table_name)
      WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' GROUP BY table_name
      UNION ALL
      SELECT CASE WHEN contype = 'f' THEN 3 ELSE 2 END,
        format('ALTER TABLE %s ADD CONSTRAINT %I %s', conrelid::regclass, conname, pg_get_constraintdef(oid))
      FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND contype <> 'n'
      UNION ALL
      SELECT 4, indexdef FROM pg_indexes WHERE schemaname = current_schema()
        AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = indexname
          AND connamespace = current_schema()::regnamespace AND contype IN ('p', 'u'))
      UNION ALL
      SELECT 5, format('CREATE VIEW %I AS %s', viewname, definition) FROM pg_views WHERE schemaname = current_schema()
      UNION ALL
      SELECT 6, pg_get_functiondef(tgfoid) FROM pg_trigger WHERE NOT tgisinternal
      UNION ALL
      SELECT 7, pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal
    ) AS definitions ORDER BY step, statement`
  return statements.map(({ statement }) => statement)
})

export const releaseRecords = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const schema = yield* releaseSchema
  const history = yield* sql`
    SELECT migration_id, name, created_at::text FROM effect_sql_migrations ORDER BY migration_id`
  const rows = {
    user: yield* sql`SELECT * FROM "user" ORDER BY email`,
    account: yield* sql`SELECT * FROM account ORDER BY id`,
    apikey: yield* sql<{ name: string }>`SELECT * FROM apikey ORDER BY name`,
    desk_attempt: yield* sql`SELECT * FROM desk_attempt ORDER BY email`,
    review_identity: yield* sql`SELECT * FROM review_identity ORDER BY id`,
    review_round: yield* sql`SELECT * FROM review_round ORDER BY review_id, n`,
    review_lifecycle: yield* sql`SELECT * FROM review_lifecycle ORDER BY review_id`,
    review_decision: yield* sql`SELECT * FROM review_decision ORDER BY id`,
    review_intake: yield* sql`SELECT * FROM review_intake ORDER BY review_id, n`,
    review_mark: yield* sql`SELECT * FROM review_mark ORDER BY review_id, n`,
    submission: yield* sql`SELECT * FROM submission ORDER BY id`,
  }
  return { schema, history, rows }
})
