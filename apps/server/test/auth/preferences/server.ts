import { config, ConflictingAuthority, requestTrust } from "../../../src/settings.ts"
import { randomUUID } from "node:crypto"
import { PgliteClient } from "@effect/sql-pglite"
import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { expect } from "@effect/vitest"
import { Clock, Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { PGliteDialect } from "kysely"
import { access, type PreferencesCommit } from "../../../src/runtime/identity.ts"
import { identity, type Identity } from "@easter-review-desk/identity/identity"
import { makeEventHttp } from "../../events/http.ts"

export const authDatabase = Effect.gen(function* () {
  const { pglite } = yield* PgliteClient.PgliteClient
  return { type: "postgres" as const, dialect: new PGliteDialect({ pglite }) }
})

export const createAccount = Effect.fnUntraced(function* (auth: Identity) {
  const body = { email: randomUUID() + "@example.invalid", password: randomUUID() }
  const { user } = yield* Effect.promise(() => auth.api.createUser({ body: { ...body, name: "Reader" } }))
  const response = yield* Effect.promise(() => auth.api.signInEmail({ body, asResponse: true }))
  const cookie = Schema.decodeUnknownSync(Schema.NonEmptyString)(response.headers.get("set-cookie")?.split(";")[0])
  const key = yield* Effect.promise(() => auth.api.createApiKey({ body: { name: "Browser", userId: user.id } }))
  return { id: user.id, session: { cookie }, key: { "x-api-key": key.key }, keyId: key.id }
})

export interface PreferencesServerOptions {
  readonly wrapSql?: (client: SqlClient.SqlClient) => SqlClient.SqlClient
  readonly onPreferencesCommit?: () => Effect.Effect<void>
}

export const openPreferencesServer = Effect.fnUntraced(function* (
  folder: string, secret: string = randomUUID(), afterAuthorization?: (request: Request) => Promise<Response>,
  options: PreferencesServerOptions = {},
) {
  const clock = yield* Clock.Clock
  const now = () => clock.currentTimeMillisUnsafe()
  const database = yield* authDatabase
  const sql = yield* SqlClient.SqlClient
  const http = makeEventHttp((incoming, _, forward) => Effect.gen(function* () {
    const path = check(incoming)
    if (path instanceof Response) return path
    const response = yield* authorize(incoming, path, () => forward(incoming, "extension"))
    if (response !== undefined) return response
    return yield* Effect.promise(() => (afterAuthorization ?? forward)(incoming))
  }))
  const { url, events, request } = yield* (options.wrapSql === undefined
    ? http : Effect.provideService(http, SqlClient.SqlClient, options.wrapSql(sql)))
  const { hostname, port } = new URL(url)
  const trust = requestTrust({ host: hostname, port: Number(port), dataFolder: folder }, Number(port))
  if (trust instanceof ConflictingAuthority) return yield* trust
  const { check } = trust
  const auth = yield* Effect.promise(() => identity(database, url, secret, now, config))
  const onCommit = options.onPreferencesCommit
  const commitPreferences: PreferencesCommit = onCommit === undefined
    ? events.commit
    : (write, event) => Effect.andThen(onCommit(), events.commit(write, event))
  const authorize = access(auth, secret, url, url,
    () => { throw new Error("Unexpected MCP dispatch") }, now, commitPreferences)
  const get = (headers: HeadersInit = {}) => request(preferencesPath, { headers })
  const patch = (body: unknown, headers: Record<string, string>, origin?: string) => request(preferencesPath, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...headers, ...(origin && { origin }) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
  const authenticated = (credentials: Record<string, string>) => (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    for (const [name, value] of Object.entries(credentials)) headers.set(name, value)
    return request(path, { ...init, headers })
  }
  return { auth, events, get, patch, request, url, authenticated }
})

export const readPreferences = Effect.fnUntraced(function* (response: Response) {
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  return yield* Effect.promise(async (): Promise<unknown> => response.json())
})
