import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export const themeMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`UPDATE "user" SET theme = 'eggproject' WHERE theme = 'klasszikus'`
})
