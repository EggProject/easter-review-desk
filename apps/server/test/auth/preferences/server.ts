import { Database } from "bun:sqlite"
import { randomUUID } from "node:crypto"
import { join } from "node:path"
import { PgliteClient } from "@effect/sql-pglite"
import { preferencesPath } from "@easter-review-desk/contract/http/preferences/preferences"
import { expect } from "@effect/vitest"
import { Clock, Effect, Option, Schema } from "effect"
import { PGliteDialect } from "kysely"
import { access } from "../../../src/auth/access.ts"
import { identity, type Identity } from "../../../src/auth/identity.ts"
import { storage } from "../../../src/config.ts"
import { ConflictingAuthority, requestTrust } from "../../../src/runtime/request-trust.ts"
import { makeEventHttp } from "../../events/http.ts"
import { testDialect } from "../../storage/test-store.ts"

export const authDatabase = Effect.fnUntraced(function* (folder: string) {
  if (testDialect === "pg") {
    const { pglite } = Option.getOrThrow(yield* Effect.serviceOption(PgliteClient.PgliteClient))
    return { type: "postgres" as const, dialect: new PGliteDialect({ pglite }) }
  }
  return yield* Effect.acquireRelease(
    Effect.sync(() => new Database(join(folder, storage.database))),
    (database) => Effect.sync(() => { database.close() }),
  )
})

export const createAccount = Effect.fnUntraced(function* (auth: Identity) {
  const body = { email: randomUUID() + "@example.invalid", password: randomUUID() }
  const { user } = yield* Effect.promise(() => auth.api.createUser({ body: { ...body, name: "Reader" } }))
  const response = yield* Effect.promise(() => auth.api.signInEmail({ body, asResponse: true }))
  const cookie = Schema.decodeUnknownSync(Schema.NonEmptyString)(response.headers.get("set-cookie")?.split(";")[0])
  const key = yield* Effect.promise(() => auth.api.createApiKey({ body: { name: "Browser", userId: user.id } }))
  return { id: user.id, session: { cookie }, key: { "x-api-key": key.key }, keyId: key.id }
})

export const openPreferencesServer = Effect.fnUntraced(function* (
  folder: string, secret: string = randomUUID(), afterAuthorization?: (request: Request) => Promise<Response>,
) {
  const clock = yield* Clock.Clock
  const now = () => clock.currentTimeMillisUnsafe()
  const database = yield* authDatabase(folder)
  const { url, events, request } = yield* makeEventHttp((incoming, _, forward) => Effect.promise(async () => {
    const path = check(incoming)
    if (path instanceof Response) return path
    return await authorize(incoming, path) ?? (afterAuthorization ?? forward)(incoming)
  }))
  const { hostname, port } = new URL(url)
  const trust = requestTrust({ host: hostname, port: Number(port), dataFolder: folder }, Number(port))
  if (trust instanceof ConflictingAuthority) return yield* trust
  const { check } = trust
  const auth = yield* Effect.promise(() => identity(database, url, secret, now))
  const authorize = access(auth, secret, url, url,
    () => { throw new Error("Unexpected MCP dispatch") }, now, events.publishPreferences)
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
  return { auth, get, patch, request, url, authenticated }
})

export const readPreferences = Effect.fnUntraced(function* (response: Response) {
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  return yield* Effect.promise(async (): Promise<unknown> => response.json())
})
