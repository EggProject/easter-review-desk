import { identityDatabase } from "./database.ts"
import { randomUUID } from "node:crypto"
import { expect, it } from "@effect/vitest"
import { Clock, Effect } from "effect"
import { TestClock } from "effect/testing"
import { identity } from "@easter-review-desk/identity/identity"
import { config } from "../../src/config.ts"

const origin = "http://localhost"
const email = "admin@example.invalid"

it.effect("migrates and authenticates on PostgreSQL with atomic per-address lockout", () => Effect.gen(function* () {
  const clock = yield* Clock.Clock
  const { pglite, database } = yield* identityDatabase
  const auth = yield* Effect.promise(() => identity(database, origin, randomUUID(), () => clock.currentTimeMillisUnsafe(), config))
  // A second process can open the store as soon as the server announces readiness.
  const resources = 'SELECT identifier FROM "oauthResource"'
  const registered = (yield* Effect.promise(() => pglite.query(resources))).rows
  expect(registered).toEqual([{ identifier: new URL("/mcp", origin).href }])
  const password = randomUUID()
  const body = { email, password, name: "Admin", role: "admin" as const }
  yield* Effect.promise(() => auth.api.createUser({ body }))
  const post = (path: string, value: unknown, headers: Record<string, string> = {}) => Effect.promise(() =>
    auth.handler(new Request(origin + "/api/auth/" + path, {
      method: "POST", headers: { "content-type": "application/json", origin, ...headers }, body: JSON.stringify(value),
    })))
  const login = (value: string, index = 0) => post("sign-in/email",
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
  expect((yield* post("sign-out", {}, { cookie })).ok).toBe(true)
  expect(yield* session()).toBeNull()
  expect((yield* post("sign-up/email", { ...body, email: "other@example.invalid" })).ok).toBe(false)
}))
