import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { migrate, StoreMigrator } from "@easter-review-desk/storage/storage"
import { identityDatabase, legacyAttempts } from "./database.ts"
import { randomUUID } from "node:crypto"
import { expect, it } from "@effect/vitest"
import { Clock, Effect } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { identity, type Identity } from "@easter-review-desk/identity/identity"
import { config } from "../../src/settings.ts"
import { migrations, startup } from "../../src/runtime/store.ts"
import { withStore } from "../storage/fixtures.ts"
import { authDatabase } from "./preferences/server.ts"
import { createLocalJWKSet, jwtVerify } from "jose"
import {
  createProtectedRoute, createReader, exchangeToken, extensionClientId, extensionFields, extensionResource,
  extensionToken, installedOrigin, installedRedirect, issuer, unpackedOrigin, unpackedRedirect,
} from "./extension-grant.ts"

const origin = "http://localhost"
const email = "admin@example.invalid"

const request = (auth: Identity, path: string, value: unknown, headers: Record<string, string> = {}) => Effect.promise(() =>
  auth.handler(new Request(origin + "/api/auth/" + path, {
    method: "POST", headers: { "content-type": "application/json", origin, ...headers }, body: JSON.stringify(value),
  })))

it.live("records a different verified connection before each grant for the same account without saving a bearer token", () =>
  Effect.scoped(Effect.gen(function* () {
    const { auth, route, pglite, database, secret } = yield* createProtectedRoute
    const { user, cookie } = yield* createReader(auth)
    const connections = () => Effect.promise(async () => (await pglite.query("SELECT * FROM extension_connection")).rows)
    expect(yield* connections()).toHaveLength(0)
    const identifiers = new Set<string>()
    for (const [source, redirect] of [[installedOrigin, installedRedirect], [unpackedOrigin, unpackedRedirect]] as const) {
      const fields = yield* extensionFields(auth, cookie, redirect)
      const response = yield* exchangeToken(route, fields, { origin: source })
      expect(response.status).toBe(200)
      expect(response.headers.get("cache-control")).toContain("no-store")
      const rows = yield* connections()
      const grant = extensionToken(yield* Effect.promise(() => response.json()))
      const { payload } = yield* Effect.promise(async () => jwtVerify(grant.access_token, createLocalJWKSet(await auth.api.getJwks()), {
        audience: extensionResource, issuer, typ: "at+jwt",
      }))
      expect(payload.sub).toBe(user.id)
      expect(payload.client_id).toBe(extensionClientId)
      expect(payload.exp).toBe(grant.expires_at)
      if (!payload.jti) throw new Error("Missing token identifier")
      identifiers.add(payload.jti)
      expect(rows).toHaveLength(identifiers.size)
      expect(JSON.stringify(rows).includes(grant.access_token)).toBe(false)
      expect(rows).toContainEqual({
        issuer, jti: payload.jti, client_id: extensionClientId, resource: extensionResource, account_id: user.id,
        installation: new URL(source).hostname, expires_at: new Date(grant.expires_at * 1000), state: "active",
      })
      expect((yield* exchangeToken(route, fields, { origin: source })).status).toBe(400)
      expect(yield* connections()).toStrictEqual(rows)
    }
    expect(identifiers.size).toBe(2)
    const before = yield* connections()
    yield* Effect.promise(() => identity(database, origin, secret, Date.now, config))
    expect(yield* connections()).toStrictEqual(before)
  })))

it.effect("registers OAuth and authenticates with atomic per-address lockout while PostgreSQL denies all further DDL", () => Effect.gen(function* () {
  const clock = yield* Clock.Clock
  const { pglite, database } = yield* identityDatabase
  yield* Effect.promise(() => pglite.exec(`
    CREATE FUNCTION reject_schema_change() RETURNS event_trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Unexpected DDL'; END $$;
    CREATE EVENT TRIGGER reject_schema_change ON ddl_command_start EXECUTE FUNCTION reject_schema_change();
  `))
  const denied = yield* Effect.flip(Effect.tryPromise({
    try: () => pglite.exec("CREATE TABLE IF NOT EXISTS desk_attempt (email text)"),
    catch: cause => String(cause),
  }))
  expect(denied).toContain("Unexpected DDL")
  const auth = yield* Effect.promise(() => identity(database, origin, randomUUID(), () => clock.currentTimeMillisUnsafe(), config))
  // A second process can open the store as soon as the server announces readiness.
  const resources = 'SELECT identifier FROM "oauthResource" ORDER BY identifier'
  const registered = (yield* Effect.promise(() => pglite.query(resources))).rows
  expect(registered).toEqual([
    { identifier: new URL("/api/extension", origin).href },
    { identifier: new URL("/mcp", origin).href },
  ])
  const password = randomUUID()
  const body = { email, password, name: "Admin", role: "admin" as const }
  yield* Effect.promise(() => auth.api.createUser({ body }))
  const login = (value: string, index = 0) => request(auth, "sign-in/email",
    { email: index % 2 ? email.toUpperCase() : email, password: value },
    { "x-forwarded-for": `192.0.2.${String(index + 1)}` })
  const { attempts, lockMs } = config.auth
  const responses = yield* Effect.forEach(Array.from({ length: attempts + 2 }), (_, i) => login("incorrect", i), { concurrency: "unbounded" })
  expect(responses.filter(r => r.status === 401)).toHaveLength(attempts)
  expect(responses.filter(r => r.status === 403)).toHaveLength(2)
  for (const response of responses) {
    expect(response.headers.has("set-cookie")).toBe(false)
    expect((yield* Effect.promise(() => response.text())).length).toBeGreaterThan(0)
  }
  expect((yield* login(password)).status).toBe(403)
  yield* TestClock.adjust(lockMs - 1)
  expect((yield* login(password)).status).toBe(403)
  yield* TestClock.adjust(1)
  const signed = yield* login(password)
  expect(signed.status).toBe(200)
  const header = signed.headers.get("set-cookie")
  expect(header).toMatch(/HttpOnly/i)
  expect(header).not.toMatch(/domain=/i)
  const cookie = header?.split(";")[0] ?? ""
  const session = () => Effect.promise(() => auth.api.getSession({ headers: new Headers({ cookie }) }))
  expect((yield* session())?.user.email).toBe(email)
  expect((yield* request(auth, "sign-out", {}, { cookie })).ok).toBe(true)
  expect(yield* session()).toBeNull()
  expect((yield* request(auth, "sign-up/email", { ...body, email: "other@example.invalid" })).ok).toBe(false)
}))

it.effect("preserves remaining attempts, the active lock and its precise expiry during adoption and restart", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const clock = yield* Clock.Clock
    yield* TestClock.setTime(Date.UTC(2026, 11, 23))
    const { attempts, lockMs } = config.auth
    const now = clock.currentTimeMillisUnsafe()
    const expires = now + lockMs - 100
    const locked = "locked@example.invalid"
    const secret = randomUUID()
    const password = randomUUID()
    const open = Effect.gen(function* () {
      const database = yield* authDatabase
      return yield* Effect.promise(() => identity(database, origin, secret, () => clock.currentTimeMillisUnsafe(), config))
    })
    const login = (auth: Identity, address: string, value: string) =>
      Effect.map(request(auth, "sign-in/email", { email: address, password: value }), response => response.status)
    const counters = Effect.flatMap(SqlClient.SqlClient, sql => sql`
      SELECT email, attempts, until_ms::text AS expires FROM desk_attempt ORDER BY email`)
    const original = [
      { email, attempts: attempts - 2, expires: String(expires) }, { email: locked, attempts, expires: String(expires) },
    ]
    yield* withStore(folder, Effect.gen(function* () {
      yield* migrate(migrations.slice(0, 12))
      yield* legacyAttempts
      const sql = yield* SqlClient.SqlClient
      yield* sql`INSERT INTO desk_attempt VALUES (${email}, ${attempts - 2}, ${expires}), (${locked}, ${attempts}, ${expires})`
      expect(yield* counters).toStrictEqual(original)
      expect(yield* migrate(migrations, startup)).toStrictEqual([[13, "better-auth"], [14, "login-attempts"], [15, "eggproject-theme"], [16, "extension-connection"]])
      const auth = yield* open
      for (const address of [email, locked]) {
        yield* Effect.promise(() => auth.api.createUser({ body: { email: address, password, name: "Reader" } }))
      }
      expect(yield* login(auth, locked, password)).toBe(403)
      expect(yield* counters).toStrictEqual(original)
      expect(yield* login(auth, email, "incorrect")).toBe(401)
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* migrate(migrations, startup)).toStrictEqual([])
      const auth = yield* open
      expect(yield* counters).toStrictEqual([
        { email, attempts: attempts - 1, expires: String(now + lockMs) }, original[1],
      ])
      expect(yield* login(auth, email.toUpperCase(), "incorrect")).toBe(401)
      expect(yield* login(auth, email, password)).toBe(403)
      yield* TestClock.adjust(expires - now - 1)
      expect(yield* login(auth, locked, password)).toBe(403)
      expect(yield* counters).toStrictEqual([{ email, attempts, expires: String(now + lockMs) }, original[1]])
      yield* TestClock.adjust(1)
      expect(yield* login(auth, locked, password)).toBe(200)
      expect(yield* counters).toStrictEqual([{ email, attempts, expires: String(now + lockMs) }])
    }))
  }))

it.effect("rejects a changed counter schema on restart without modifying the existing history", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    yield* withStore(folder, Effect.gen(function* () {
      yield* migrate(migrations, startup)
      const store = yield* StoreMigrator
      const before = yield* store.read
      const sql = yield* SqlClient.SqlClient
      yield* sql`ALTER TABLE desk_attempt ALTER COLUMN attempts TYPE bigint`
      expect(yield* Effect.flip(migrate(migrations, startup))).toMatchObject({ version: 14, kind: "BadState" })
      expect(yield* store.read).toStrictEqual(before)
    }))
  }))
