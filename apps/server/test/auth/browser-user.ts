import { testDatabase } from "../runtime/postgres.ts"
import { randomUUID } from "node:crypto"
import { config } from "../../src/config.ts"
import { Effect, Schema } from "effect"
import { openIdentity } from "../../src/auth/open.ts"
import { runMain } from "../../src/runtime/run-main.ts"

const { dataFolder, email, password, origin, redirect, mcp, postgres } = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  postgres: Schema.optionalKey(Schema.Struct({
    host: Schema.NonEmptyString, database: Schema.NonEmptyString, user: Schema.NonEmptyString, passwordFile: Schema.NonEmptyString,
  })),
  mcp: Schema.optionalKey(Schema.Boolean), dataFolder: Schema.String, email: Schema.String, password: Schema.String, origin: Schema.URLFromString, redirect: Schema.optionalKey(Schema.String),
})))(await Bun.stdin.text())

runMain(Effect.scoped(Effect.gen(function* () {
  const { auth } = yield* openIdentity({
    dataFolder, host: origin.hostname, port: Number(origin.port),
    database: postgres ? { ...postgres, port: config.database.postgres.port } : testDatabase(dataFolder),
  }, origin)
  const { user } = yield* Effect.promise(() => auth.api.createUser({ body: { email, password, name: "Reader", role: "admin" } }))
  if (mcp) {
    const { token } = yield* Effect.promise(() => auth.api.signJWT({ body: { payload: {
      iss: origin.origin + "/api/auth", aud: origin.origin + "/mcp", sub: user.id, azp: randomUUID(), scope: config.mcp.scope,
    } } }))
    console.log(token)
  }
  if (redirect) {
    const signed = yield* Effect.promise(() => auth.api.signInEmail({ body: { email, password }, asResponse: true }))
    const cookie = signed.headers.get("set-cookie")?.split(";")[0]
    if (!cookie) return yield* Effect.die("Missing test session")
    const client = yield* Effect.promise(() => auth.api.adminCreateOAuthClient({
      headers: new Headers({ cookie }),
      body: {
        redirect_uris: [redirect], scope: "desk offline_access", grant_types: ["authorization_code", "refresh_token"],
        token_endpoint_auth_method: "none", resources: [new URL("/mcp", origin).href],
      },
    }))
    console.log(client.client_id)
  }
})))
