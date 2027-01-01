import { testDatabase } from "../runtime/postgres.ts"
import { randomUUID } from "node:crypto"
import { config } from "../../src/settings.ts"
import { prepareStore } from "../../src/runtime/prepare.ts"
import { Effect } from "effect"
import { decodeBrowserUser } from "@easter-review-desk/test-fixtures/server/auth/browser-user"
import { openIdentity } from "@easter-review-desk/identity/identity"
import { runMain } from "../../src/runtime/run-main.ts"

const { dataFolder, email, password, origin, redirect, mcp, postgres } = decodeBrowserUser(await Bun.stdin.text())

runMain(Effect.scoped(Effect.gen(function* () {
  const store = {
    dataFolder,
    database: postgres ? { ...postgres, port: config.database.postgres.port } : testDatabase(dataFolder),
  }
  yield* Effect.scoped(prepareStore(store))
  const { auth } = yield* openIdentity(store, origin, config)
  const { user } = yield* Effect.promise(() => auth.api.createUser({ body: { email, password, name: "Reader", role: "admin" } }))
  if (mcp) {
    const { token } = yield* Effect.promise(() => auth.api.signJWT({ body: { payload: {
      iss: origin.origin + "/api/auth", aud: origin.origin + "/mcp", sub: user.id, azp: randomUUID(), scope: config.mcp.scope,
    } } }))
    console.log(JSON.stringify({ token, protocolVersion: config.mcp.protocolVersion }))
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
