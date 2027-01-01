import { randomUUID } from "node:crypto"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { apiKey } from "@better-auth/api-key"
import { PgliteClient } from "@effect/sql-pglite"
import { expect, it } from "@effect/vitest"
import { betterAuth, type BetterAuthOptions } from "better-auth"
import { getMigrations } from "better-auth/db/migration"
import { Clock, Effect } from "effect"
import { SqlClient } from "effect/sql"
import { identityOptions } from "@easter-review-desk/identity/identity"
import { config, decodeConfig } from "../../../src/settings.ts"
import { migrations, startup } from "../../../src/runtime/store.ts"
import { migrate, StoreMigrator } from "@easter-review-desk/storage/storage"
import { hasColumn } from "@easter-review-desk/storage/sql-columns"
import { openFrames } from "../../events/frames.ts"
import { inPreIdentityStore } from "../../reviews/batch/store.ts"
import { withStore } from "../../storage/fixtures.ts"
import { releaseRecords, releaseSchema, restoreRecords } from "../../storage/release-records.ts"
import { releaseInputs } from "../../storage/upgrade-fixture.ts"
import { issuedChecksums } from "../../storage/upgraded-reference.ts"
import { cartSubmission } from "../../submissions/cart.ts"
import { savedRecord, write } from "../../submissions/requests.ts"
import { legacyAttempts } from "../database.ts"
import { authDatabase, createAccount, openPreferencesServer, readPreferences } from "./server.ts"

const currentOptions = Effect.gen(function* () {
  const database = yield* authDatabase
  const clock = yield* Clock.Clock
  return yield* Effect.promise(() => identityOptions(database, "http://localhost", randomUUID(), () => clock.currentTimeMillisUnsafe(), config))
})

// Generate independent reference schemas with Better Auth only inside the isolated test database.
const installReference = Effect.fnUntraced(function* (options: BetterAuthOptions) {
  const { pglite } = yield* PgliteClient.PgliteClient
  const plan = yield* Effect.promise(() => getMigrations(options))
  const statements = yield* Effect.promise(plan.compileMigrations)
  yield* Effect.promise(() => pglite.exec(statements))
})

const pending = [[13, "better-auth"], [14, "login-attempts"], [15, "eggproject-theme"], [16, "extension-connection"]]

it.effect("creates the exact configured Better Auth tables, fields, constraints and indexes before the attempt table", () =>
  Effect.gen(function* () {
    const expected = yield* inPreIdentityStore(() => Effect.gen(function* () {
      yield* installReference(yield* currentOptions)
      return yield* releaseSchema
    }))
    yield* inPreIdentityStore(() => Effect.gen(function* () {
      expect(yield* migrate(migrations.slice(0, 13))).toStrictEqual([[13, "better-auth"]])
      expect(yield* releaseSchema).toStrictEqual(expected)
      expect(yield* hasColumn("desk_attempt", "attempts")).toBe(false)
      expect(yield* migrate(migrations, startup)).toStrictEqual([[14, "login-attempts"], [15, "eggproject-theme"], [16, "extension-connection"]])
      expect(yield* hasColumn("desk_attempt", "attempts")).toBe(true)
    }))
  }))

it.live("adopts all matching plugin tables without copying accounts, keys or sessions", () =>
  inPreIdentityStore(() => Effect.gen(function* () {
    const options = yield* currentOptions
    yield* installReference(options)
    yield* legacyAttempts
    const auth = betterAuth(options)
    const { id, session } = yield* createAccount(auth)
    const sql = yield* SqlClient.SqlClient
    const records = sql`SELECT u.tableoid, u.ctid, u.xmin, row_to_json(u)::text, a.tableoid AS account,
      a.xmin AS password, s.tableoid AS session, s.xmin AS token, k.tableoid AS key, k.xmin AS permission
      FROM "user" u JOIN account a ON a."userId" = u.id JOIN desk_auth_session s ON s."userId" = u.id
      JOIN apikey k ON k."referenceId" = u.id WHERE u.id = ${id}`
    const before = yield* records
    expect(before).toHaveLength(1)
    expect(yield* migrate(migrations, startup)).toStrictEqual(pending)
    expect(yield* records).toStrictEqual(before)
    expect((yield* Effect.promise(() => auth.api.getSession({ headers: new Headers(session) })))?.user.id).toBe(id)
    expect(yield* migrate(migrations, startup)).toStrictEqual([])
  })))

it.effect.each([
  "DROP TABLE verification",
  "ALTER TABLE apikey ALTER COLUMN remaining TYPE bigint",
  'ALTER TABLE "user" ADD COLUMN unexpected text',
  'ALTER TABLE account DROP CONSTRAINT "account_userId_fkey"',
  'DROP INDEX "oauthAccessToken_refreshId_idx"',
  'CREATE INDEX extra ON "oauthResource" (name)',
  'ALTER TABLE "oauthClientAssertion" ALTER COLUMN "expiresAt" DROP NOT NULL',
  'INSERT INTO "oauthConsent" (id, "clientId", scopes, "createdAt", "updatedAt") VALUES (\'bad\', \'absent\', \'[]\', now(), now())',
])("refuses an unrecognized schema before recording the identity step or attempting the counter on %s", statement =>
  inPreIdentityStore(() => Effect.gen(function* () {
    yield* installReference(yield* currentOptions)
    const sql = yield* SqlClient.SqlClient
    if (statement.startsWith("INSERT")) {
      // Restoring with triggers disabled can leave an orphan under a validated foreign key.
      yield* sql.withTransaction(Effect.andThen(sql`SET LOCAL session_replication_role = replica`, sql.unsafe(statement)))
    } else {
      yield* sql.unsafe(statement)
    }
    const before = yield* releaseSchema
    const store = yield* StoreMigrator
    const history = yield* store.read
    const attempted: number[] = []
    const failure = yield* Effect.flip(migrate(migrations, startup).pipe(Effect.provideService(StoreMigrator, {
      ...store,
      apply: step => Effect.sync(() => { attempted.push(step.id) }).pipe(Effect.andThen(store.apply(step))),
    })))
    expect(failure).toMatchObject({ kind: "BadState", message: "Migration 13 (better-auth) failed" })
    expect(attempted).toStrictEqual([13])
    expect(yield* store.read).toStrictEqual(history)
    expect(yield* releaseSchema).toStrictEqual(before)
  })))

it("requires a boolean API key rate limit setting independently of sign-in policy", () => {
  const withLimit = (apiKeyRateLimitEnabled: unknown) =>
    decodeConfig({ ...config, auth: { ...config.auth, apiKeyRateLimitEnabled } })
  expect(config.auth.apiKeyRateLimitEnabled).toBe(false)
  expect(withLimit(true).auth).toEqual({ ...config.auth, apiKeyRateLimitEnabled: true })
  for (const invalid of [undefined, null, 0, "false"]) expect(() => withLimit(invalid)).toThrow()
})

it.live("adds nullable columns to a populated store and keeps old and new keys usable across reads, submissions and events", () =>
  inPreIdentityStore((folder) => Effect.gen(function* () {
    const current = yield* currentOptions
    const legacy = {
      ...current,
      user: {},
      plugins: current.plugins.map((plugin) => plugin.id === "api-key" ? apiKey() : plugin),
    }
    yield* installReference(legacy)
    const previous = betterAuth(legacy)
    const account = { email: "reader@example.invalid", name: "Reader" }
    const { user } = yield* Effect.promise(() => previous.api.createUser({ body: { ...account, password: randomUUID() } }))
    const old = yield* Effect.promise(() => previous.api.createApiKey({ body: { userId: user.id, name: "Original" } }))
    expect(old.rateLimitEnabled).toBe(true)
    for (const field of ["theme", "mode", "language"]) expect(yield* hasColumn("user", field)).toBe(false)

    expect(yield* migrate(migrations, startup)).toStrictEqual(pending)
    const { auth, get, authenticated } = yield* openPreferencesServer(folder, current.secret)
    for (const field of ["theme", "mode", "language"]) expect(yield* hasColumn("user", field)).toBe(true)
    const sql = yield* SqlClient.SqlClient
    const defaults = { theme: null, mode: null, language: null }
    expect(yield* sql`SELECT id, email, name, theme, mode, language FROM "user"`).toStrictEqual([{ id: user.id, ...account, ...defaults }])

    const sample = yield* Effect.promise(cartSubmission)
    const created = yield* createAccount(auth)
    for (const key of [{ "x-api-key": old.key }, created.key]) {
      for (let index = 0; index < 30; index++) expect(yield* readPreferences(yield* get(key))).toStrictEqual(defaults)
      const request = authenticated(key)
      const saved = yield* savedRecord(yield* write(request, "POST", "", sample))
      const next = yield* openFrames(request)
      const frame = yield* next
      if (frame.kind !== "snapshot") throw new Error("Missing snapshot")
      expect(frame.state.submissions).toContainEqual(saved)
    }
  })))

it.live("adds language before migrating the theme and keeps the existing mode", () =>
  inPreIdentityStore((folder) => Effect.gen(function* () {
    const current = yield* currentOptions
    const { theme, mode } = current.user.additionalFields
    const legacy = { ...current, user: { additionalFields: { theme, mode } } }
    yield* installReference(legacy)
    const previous = betterAuth(legacy)
    const data = { theme: "klasszikus", mode: "dark" }
    const body = { email: "reader@example.invalid", name: "Reader", password: randomUUID(), data }
    const { user } = yield* Effect.promise(() => previous.api.createUser({ body }))
    const key = yield* Effect.promise(() => previous.api.createApiKey({ body: { userId: user.id, name: "Original" } }))
    expect(yield* hasColumn("user", "language")).toBe(false)
    expect(yield* migrate(migrations, startup)).toStrictEqual(pending)
    const { get } = yield* openPreferencesServer(folder, current.secret)
    expect(yield* hasColumn("user", "language")).toBe(true)
    expect(yield* readPreferences(yield* get({ "x-api-key": key.key }))).toStrictEqual({
      theme: "eggproject", mode: data.mode, language: null,
    })
    const sql = yield* SqlClient.SqlClient
    expect(yield* sql`SELECT theme, mode, language FROM "user" WHERE id = ${user.id}`)
      .toStrictEqual([{ theme: "eggproject", mode: data.mode, language: null }])
  })))

it.effect("rechecks the identity schema on a fully recorded store and reports the affected version", () =>
  inPreIdentityStore(() => Effect.gen(function* () {
    yield* migrate(migrations, startup)
    const store = yield* StoreMigrator
    const before = yield* store.read
    const sql = yield* SqlClient.SqlClient
    yield* sql`DROP INDEX "oauthConsent_clientId_idx"`
    expect(yield* Effect.flip(migrate(migrations, startup))).toMatchObject({ version: 13, kind: "BadState" })
    expect(yield* store.read).toStrictEqual(before)
  })))

it.effect("upgrades only exact classic themes on v0.61.0 accounts after step fourteen and skips them on reopen", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const { records } = yield* releaseInputs
    const accounts = Effect.flatMap(SqlClient.SqlClient, sql => sql`
      SELECT email, theme, mode, language, xmin::text AS written FROM "user" ORDER BY email`)
    const upgraded = yield* withStore(folder, Effect.gen(function* () {
      yield* restoreRecords(records)
      yield* migrate(migrations.slice(0, 14))
      const sql = yield* SqlClient.SqlClient
      for (const [index, theme] of ["klasszikus", "Klasszikus", "klasszikus ", "removed", ""].entries()) {
        const name = `reader-${String(index)}`
        yield* sql`INSERT INTO "user" (id, name, email, "emailVerified", theme, mode, language)
          VALUES (${name}, ${name}, ${name + "@example.invalid"}, false, ${theme}, 'system', 'hu')`
      }
      const before = yield* accounts
      expect(before.filter(row => row.theme === "klasszikus")).toHaveLength(2)
      const store = yield* StoreMigrator
      const previous = yield* store.read
      expect((yield* releaseRecords).history.slice(0, 11)).toStrictEqual(records.history)
      expect(yield* migrate(migrations, startup)).toStrictEqual([[15, "eggproject-theme"], [16, "extension-connection"]])
      const [step] = yield* sql`SELECT xmin::text AS written FROM effect_sql_migrations WHERE migration_id = 15`
      const after = yield* accounts
      expect(after).toStrictEqual(before.map(row => row.theme === "klasszikus"
        ? { ...row, theme: "eggproject", written: step?.written } : row))
      const history = yield* store.read
      expect(history.entries.slice(0, 14)).toStrictEqual(previous.entries)
      expect(history.entries.slice(14)).toMatchObject([
        { id: 15, name: "eggproject-theme", checksum: issuedChecksums[3] },
        { id: 16, name: "extension-connection", checksum: issuedChecksums[4] },
      ])
      return { after, history }
    }))
    yield* withStore(folder, Effect.gen(function* () {
      expect(yield* migrate(migrations, startup)).toStrictEqual([])
      expect(yield* accounts).toStrictEqual(upgraded.after)
      expect(yield* (yield* StoreMigrator).read).toStrictEqual(upgraded.history)
    }))
  }))
