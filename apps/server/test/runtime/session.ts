import { Effect, Schema } from "effect"
import { SqlClient, Statement } from "effect/sql"
import { readDeskSnapshot } from "@easter-review-desk/review-operations/queries"
import { runServerCommand } from "../../src/runtime/config.ts"
import { runMain } from "../../src/runtime/run-main.ts"
import { postgresStore } from "@easter-review-desk/storage/storage"

const expiry = Schema.decodeUnknownSync(Schema.Tuple([Schema.Struct({ expiry: Schema.Number })]))

// The Playwright runner signs in one reader. Age the session so the ticket request must extend it.
const checkSession = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const [aged] = expiry(yield* sql`
    UPDATE desk_auth_session SET "expiresAt" = "expiresAt" - interval '2 days'
    RETURNING extract(epoch FROM "expiresAt")::double precision AS expiry
  `)
  yield* sql.withTransaction(Effect.gen(function* () {
    yield* sql`LOCK TABLE submission IN ACCESS EXCLUSIVE MODE`
    yield* sql`
      INSERT INTO submission (id, page_url, page_title, sent_at, marks)
      VALUES ('before', 'https://example.com/', 'Card', '2026-01-01T10:00:00Z', '[]')
    `
    const snapshot = yield* readDeskSnapshot.pipe(Effect.provideService(Statement.CurrentTransformer, (statement) =>
      statement.compile()[0].includes("FROM submission")
        ? Effect.promise(async () => {
          console.log("reading")
          // The runner closes the pipe after redeeming the ticket or when it shuts down.
          await Bun.stdin.text()
          return statement
        })
        : Effect.succeed(statement)))
    if (snapshot.submissions.length !== 1 || snapshot.submissions[0]?.id !== "before") {
      return yield* Effect.die(new Error("The snapshot lost the uncommitted submission"))
    }
    const [current] = expiry(yield* sql`
      SELECT extract(epoch FROM "expiresAt")::double precision AS expiry FROM desk_auth_session
    `)
    if (current.expiry <= aged.expiry) return yield* Effect.die(new Error("The session did not refresh during the snapshot"))
    yield* sql`DELETE FROM submission WHERE id = 'before'`
  }))
})

runMain(runServerCommand(Bun.argv.slice(2), ({ database }) => checkSession.pipe(Effect.provide(postgresStore(database)))))
