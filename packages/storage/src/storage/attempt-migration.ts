import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import type { Table } from "./constraints.ts"
import { invalidHistory } from "./history.ts"
import { emptySchema, schemaChecksum } from "./schema.ts"

export const attemptTable: Table = {
  name: "desk_attempt", required: ["email", "attempts", "until_ms"], keys: [["email"]],
}

export const attemptSchema = schemaChecksum([attemptTable.name])
export const currentAttempts = "fcae42e5ac484b0d6166afa2e12c0e4723e0a5149e2a3c00038af0470d00ef3c"

export const attemptMigration = Effect.gen(function* () {
  const signature = yield* attemptSchema
  if (signature === currentAttempts) return
  if (signature !== emptySchema) return yield* invalidHistory("Unexpected login attempt schema")
  const sql = yield* SqlClient.SqlClient
  yield* sql`CREATE TABLE desk_attempt (
    email TEXT PRIMARY KEY, attempts INTEGER NOT NULL, until_ms BIGINT NOT NULL
  )`
})
