import { storageSettings } from "../settings.ts"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"

export class DatabaseCollationUnsupported extends Schema.TaggedError<DatabaseCollationUnsupported>()("DatabaseCollationUnsupported", {
  found: Schema.String,
  expected: Schema.String,
}) {
  override get message() {
    return `The PostgreSQL database sorts text with the ${this.found} collation; create it with ${this.expected}`
  }
}

const decode = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ collation: Schema.String })))

export const requireCollation = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const [row] = decode(yield* sql`SELECT datcollate AS collation FROM pg_database WHERE datname = current_database()`)
  const expected = storageSettings.fields.database.fields.postgres.fields.collation.literal
  const found = row?.collation ?? ""
  if (found !== expected) return yield* new DatabaseCollationUnsupported({ found, expected })
})
