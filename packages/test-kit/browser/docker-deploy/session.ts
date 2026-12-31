import { SQL } from "bun"
import { Schema } from "effect"
import { decodeTarget, deploy } from "./config.ts"
import { databaseConnection } from "./engine.ts"

const host = Schema.decodeUnknownSync(Schema.NonEmptyString)(Bun.argv[2])
const target = decodeTarget(process.env[deploy.targetVariable])
const connection = databaseConnection(target, host)
const sql = new SQL({
  adapter: "postgres", hostname: connection.host, database: connection.database, username: connection.user,
  password: await Bun.file(connection.passwordFile).text(),
})
const expiry = Schema.decodeUnknownSync(Schema.Tuple([Schema.Struct({ expiry: Schema.Number })]))

try {
  // The runner signed in exactly one reader. Age the session so the next request must write a new expiry.
  const [aged] = expiry(await sql<unknown>`
    UPDATE desk_auth_session SET "expiresAt" = "expiresAt" - interval '2 days'
    RETURNING extract(epoch FROM "expiresAt")::double precision AS expiry
  `)
  await sql.begin(async (writer) => {
    await writer<unknown>`LOCK TABLE submission IN ACCESS EXCLUSIVE MODE`
    console.log("locked")
    // End of input means the ticket request finished, or the runner shut down.
    await Bun.stdin.text()
    const [current] = expiry(await writer<unknown>`
      SELECT extract(epoch FROM "expiresAt")::double precision AS expiry FROM desk_auth_session
    `)
    if (current.expiry <= aged.expiry) throw new Error("The session did not refresh during the write")
  })
} finally {
  await sql.close()
}
