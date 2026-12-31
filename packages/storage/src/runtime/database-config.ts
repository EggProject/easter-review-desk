import { Effect, Schema } from "effect"
import { hostName, portNumber } from "../settings.ts"
import { databaseFlags, type DatabaseConfig } from "../storage/database.ts"

export interface DatabaseFlags {
  readonly host: string | undefined
  readonly port: string
  readonly database: string | undefined
  readonly user: string | undefined
  readonly passwordFile: string | undefined
}

// A host name or address, or the directory of the server's unix socket (a path starting with /).
const socketDirectory = Schema.String.check(Schema.isPattern(/^\/[^\0]*$/))
const text = Schema.String.check(Schema.isPattern(/\S/), Schema.makeFilter((value: string) => !value.includes("\0")))
const port = Schema.String.check(Schema.isPattern(/^\d+$/)).pipe(
  Schema.decodeTo(Schema.NumberFromString), Schema.decodeTo(portNumber.check(Schema.isGreaterThan(0))),
)

// The schema keys are the flag names, so a decoding failure names the flag to fix.
const postgresSchema = Schema.Struct({
  [databaseFlags.host]: Schema.Union([hostName, socketDirectory]),
  [databaseFlags.port]: port,
  [databaseFlags.database]: text,
  [databaseFlags.user]: text,
  [databaseFlags.passwordFile]: text,
})

export const decodeDatabase = Effect.fnUntraced(function* (flags: DatabaseFlags) {
  const decoded = yield* Schema.decodeUnknownEffect(postgresSchema)({
    [databaseFlags.host]: flags.host,
    [databaseFlags.port]: flags.port,
    [databaseFlags.database]: flags.database,
    [databaseFlags.user]: flags.user,
    [databaseFlags.passwordFile]: flags.passwordFile,
  })
  return {
    host: decoded[databaseFlags.host],
    port: decoded[databaseFlags.port],
    database: decoded[databaseFlags.database],
    user: decoded[databaseFlags.user],
    passwordFile: decoded[databaseFlags.passwordFile],
  } satisfies DatabaseConfig
})
