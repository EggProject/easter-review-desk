import { randomUUID } from "node:crypto"
import { apiKey } from "@better-auth/api-key"
import { expect, it } from "@effect/vitest"
import { betterAuth } from "better-auth"
import { getMigrations } from "better-auth/db/migration"
import { Clock, Effect } from "effect"
import { SqlClient } from "effect/sql"
import { identityOptions } from "@easter-review-desk/identity/identity"
import { config, decodeConfig } from "../../../src/config.ts"
import { hasColumn } from "@easter-review-desk/storage/sql-columns"
import { openFrames } from "../../events/frames.ts"
import { inBatchStore } from "../../reviews/batch/store.ts"
import { cartSubmission } from "../../submissions/cart.ts"
import { savedRecord, write } from "../../submissions/requests.ts"
import { authDatabase, createAccount, openPreferencesServer, readPreferences } from "./server.ts"

it("requires a boolean API key rate limit setting independently of sign-in policy", () => {
  const withLimit = (apiKeyRateLimitEnabled: unknown) =>
    decodeConfig({ ...config, auth: { ...config.auth, apiKeyRateLimitEnabled } })
  expect(config.auth.apiKeyRateLimitEnabled).toBe(false)
  expect(withLimit(true).auth).toEqual({ ...config.auth, apiKeyRateLimitEnabled: true })
  for (const invalid of [undefined, null, 0, "false"]) expect(() => withLimit(invalid)).toThrow()
})

it.live("adds nullable columns to a populated store and keeps old and new keys usable across reads, submissions and events", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const database = yield* authDatabase
    const secret = randomUUID()
    const clock = yield* Clock.Clock
    const current = yield* Effect.promise(() => identityOptions(database, "http://localhost", secret, () => clock.currentTimeMillisUnsafe(), config))
    const legacy = {
      ...current,
      user: {},
      plugins: current.plugins.map((plugin) => plugin.id === "api-key" ? apiKey() : plugin),
    }
    const migrations = yield* Effect.promise(() => getMigrations(legacy))
    yield* Effect.promise(migrations.runMigrations)
    const previous = betterAuth(legacy)
    const account = { email: "reader@example.invalid", name: "Reader" }
    const { user } = yield* Effect.promise(() => previous.api.createUser({ body: { ...account, password: randomUUID() } }))
    const old = yield* Effect.promise(() => previous.api.createApiKey({ body: { userId: user.id, name: "Original" } }))
    expect(old.rateLimitEnabled).toBe(true)
    for (const field of ["theme", "mode", "language"]) expect(yield* hasColumn("user", field)).toBe(false)

    const { auth, get, authenticated } = yield* openPreferencesServer(folder, secret)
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

it.live("adds language to an existing account without replacing its theme or mode", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const database = yield* authDatabase
    const secret = randomUUID()
    const clock = yield* Clock.Clock
    const current = yield* Effect.promise(() => identityOptions(database, "http://localhost", secret, () => clock.currentTimeMillisUnsafe(), config))
    const { theme, mode } = current.user.additionalFields
    const legacy = { ...current, user: { additionalFields: { theme, mode } } }
    const migrations = yield* Effect.promise(() => getMigrations(legacy))
    yield* Effect.promise(migrations.runMigrations)
    const previous = betterAuth(legacy)
    const data = { theme: "klasszikus", mode: "dark" }
    const body = { email: "reader@example.invalid", name: "Reader", password: randomUUID(), data }
    const { user } = yield* Effect.promise(() => previous.api.createUser({ body }))
    const key = yield* Effect.promise(() => previous.api.createApiKey({ body: { userId: user.id, name: "Original" } }))
    expect(yield* hasColumn("user", "language")).toBe(false)
    const { get } = yield* openPreferencesServer(folder, secret)
    expect(yield* hasColumn("user", "language")).toBe(true)
    expect(yield* readPreferences(yield* get({ "x-api-key": key.key }))).toStrictEqual({
      theme: null, mode: data.mode, language: null,
    })
    const sql = yield* SqlClient.SqlClient
    expect(yield* sql`SELECT theme, mode, language FROM "user" WHERE id = ${user.id}`)
      .toStrictEqual([{ ...data, language: null }])
  })))
