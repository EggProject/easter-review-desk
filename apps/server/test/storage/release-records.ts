import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import type { Identity } from "../../src/auth/identity.ts"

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
  schema: Schema.JsonObject,
  history: Schema.NonEmptyArray(Schema.Struct({
    migration_id: Schema.Int, name: Schema.NonEmptyString, created_at: Schema.NonEmptyString,
  })),
  permissions: Schema.NonEmptyArray(permission),
  rows: Schema.Struct({
    user: rows, account: rows, desk_attempt: rows, review_identity: rows, review_round: rows,
    review_lifecycle: rows, review_decision: rows, review_intake: rows, review_mark: rows, submission: rows,
  }),
})

const decodePermissions = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.mutable(Schema.Array(Schema.String)))))

export const restoreRecords = Effect.fnUntraced(function* (auth: Identity, password: string, records: typeof Records.Type) {
  const sql = yield* SqlClient.SqlClient
  // The runner supplies new timestamps. Preserve the release times only for matching migration IDs and names.
  for (const { migration_id, name, created_at } of records.history) {
    yield* sql`UPDATE effect_sql_migrations SET created_at = ${created_at}
      WHERE migration_id = ${migration_id} AND name = ${name}`
  }
  for (const [table, entries] of Object.entries(records.rows)) {
    yield* sql`INSERT INTO ${sql(table)} ${sql.insert(entries)}`
  }
  const hash = yield* Effect.promise(async () => (await auth.$context).password.hash(password))
  yield* sql`UPDATE account SET password = ${hash} WHERE "providerId" = 'credential'`
  const keys = new Map<string, string>()
  for (const { name, referenceId, permissions } of records.permissions) {
    const body = { name, userId: referenceId, ...(permissions && { permissions: decodePermissions(permissions) }) }
    const { key } = yield* Effect.promise(() => auth.api.createApiKey({ body }))
    keys.set(name, key)
  }
  return keys
})

export const releaseRecords = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const columns = yield* sql`
    SELECT table_name, string_agg(format('%I %s%s%s', column_name, data_type,
      CASE WHEN is_nullable = 'NO' THEN ' NOT NULL' ELSE '' END,
      COALESCE(' DEFAULT ' || column_default, '')), ', ' ORDER BY ordinal_position) AS definition
    FROM information_schema.columns WHERE table_schema = current_schema()
    GROUP BY table_name ORDER BY table_name`
  const constraints = yield* sql`
    SELECT conrelid::regclass::text AS relation, conname, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE connamespace = current_schema()::regnamespace
    ORDER BY relation, conname`
  const indexes = yield* sql`
    SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() ORDER BY indexname`
  const triggers = yield* sql`
    SELECT pg_get_triggerdef(oid) AS definition, pg_get_functiondef(tgfoid) AS implementation
    FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgname`
  const history = yield* sql`
    SELECT migration_id, name, created_at::text FROM effect_sql_migrations ORDER BY migration_id`
  // Only the credential binding and the grant survive a replay. Passwords, keys and sessions are ephemeral.
  const permissions = yield* sql`
    SELECT "referenceId", name, enabled, "rateLimitEnabled", permissions FROM apikey ORDER BY name`
  const rows = {
    user: yield* sql`SELECT * FROM "user" ORDER BY email`,
    account: yield* sql`SELECT id, "accountId", "providerId", "userId", "createdAt", "updatedAt" FROM account ORDER BY id`,
    desk_attempt: yield* sql`SELECT * FROM desk_attempt ORDER BY email`,
    review_identity: yield* sql`SELECT * FROM review_identity ORDER BY id`,
    review_round: yield* sql`SELECT * FROM review_round ORDER BY review_id, n`,
    review_lifecycle: yield* sql`SELECT * FROM review_lifecycle ORDER BY review_id`,
    review_decision: yield* sql`SELECT * FROM review_decision ORDER BY id`,
    review_intake: yield* sql`SELECT * FROM review_intake ORDER BY review_id, n`,
    review_mark: yield* sql`SELECT * FROM review_mark ORDER BY review_id, n`,
    submission: yield* sql`SELECT * FROM submission ORDER BY id`,
  }
  return { schema: { columns, constraints, indexes, triggers }, history, permissions, rows }
})
