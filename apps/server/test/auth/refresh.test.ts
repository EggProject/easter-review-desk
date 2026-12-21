import { Database } from "bun:sqlite"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { expect, it } from "@effect/vitest"
import { Clock, Effect, Schema } from "effect"
import { TestClock } from "effect/testing"
import { decodeJwt } from "jose"
import { vi } from "vitest"
import { identity, type Identity } from "../../src/auth/identity.ts"
import { config } from "../../src/config.ts"

const origin = "http://localhost"
const callback = "https://client.invalid/callback"
const resource = origin + "/mcp"
const scope = config.mcp.scope + " offline_access"
const tokens = Schema.decodeUnknownSync(Schema.Struct({
  access_token: Schema.NonEmptyString, refresh_token: Schema.NonEmptyString, expires_in: Schema.Int,
}))
const redirected = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.URLFromString }))
const required = Schema.decodeUnknownSync(Schema.NonEmptyString)

async function grant(auth: Identity) {
  const user = { email: randomUUID() + "@example.invalid", password: randomUUID() }
  await auth.api.createUser({ body: { ...user, name: "Reader", role: "admin" } })
  const signed = await auth.api.signInEmail({ body: user, asResponse: true })
  const cookie = required(signed.headers.get("set-cookie")?.split(";")[0])
  const headers = new Headers({ cookie })
  const client = await auth.api.adminCreateOAuthClient({
    headers, body: {
      redirect_uris: [callback], scope, grant_types: ["authorization_code", "refresh_token"],
      token_endpoint_auth_method: "none", resources: [resource],
    },
  })
  const verifier = randomBytes(32).toString("base64url")
  const common = { client_id: client.client_id, resource }
  const query = new URLSearchParams({
    ...common, redirect_uri: callback, response_type: "code", scope, state: randomUUID(),
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  })
  const consent = await auth.handler(new Request(origin + "/api/auth/oauth2/authorize?" + query.toString(), { headers }))
  const target = new URL(required(consent.headers.get("location")), origin)
  expect(target.pathname).toBe("/consent")
  const decision = await auth.handler(new Request(origin + "/api/auth/oauth2/consent", {
    method: "POST", headers: { cookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ accept: true, oauth_query: target.search.slice(1) }),
  }))
  const code = required(redirected(await decision.json()).url.searchParams.get("code"))
  const exchange = (fields: Record<string, string>) => auth.handler(new Request(origin + "/api/auth/oauth2/token", {
    method: "POST", body: new URLSearchParams({ ...common, ...fields }),
  }))
  const issued = await exchange({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: callback })
  return {
    issued: tokens(await issued.json()),
    refresh: (value: string) => exchange({ grant_type: "refresh_token", refresh_token: value }),
  }
}

for (const scenario of ["reuse", "expiry"]) {
  it.effect("rotates refresh tokens and rejects " + scenario, () => Effect.gen(function* () {
    const clock = yield* Clock.Clock
    yield* Effect.addFinalizer(() => Effect.sync(() => { vi.useRealTimers() }))
    const advance = (seconds: number) => Effect.gen(function* () {
      yield* TestClock.adjust(seconds * 1000)
      vi.setSystemTime(clock.currentTimeMillisUnsafe())
    })
    yield* advance(Date.UTC(2026, 0, 1) / 1000)
    const db = yield* Effect.acquireRelease(Effect.sync(() => new Database(":memory:")), (db) => Effect.sync(() => { db.close() }))
    const auth = yield* Effect.promise(() => identity(db, origin, randomUUID(), () => clock.currentTimeMillisUnsafe()))
    const { issued, refresh } = yield* Effect.promise(() => grant(auth))
    const { accessTokenExpiresIn, refreshTokenExpiresIn } = config.mcp
    expect(issued.expires_in).toBe(accessTokenExpiresIn)
    expect(decodeJwt(issued.access_token).exp).toBe(clock.currentTimeMillisUnsafe() / 1000 + accessTokenExpiresIn)
    yield* advance(accessTokenExpiresIn)
    const result = yield* Effect.promise(() => refresh(issued.refresh_token))
    const next = tokens(yield* Effect.promise(() => result.json()))
    expect(next.refresh_token === issued.refresh_token).toBe(false)
    expect(next.access_token === issued.access_token).toBe(false)
    if (scenario === "reuse") {
      yield* advance(31)
      expect((yield* Effect.promise(() => refresh(issued.refresh_token))).status).toBe(400)
    } else {
      yield* advance(refreshTokenExpiresIn - 1)
      const rolled = yield* Effect.promise(() => refresh(next.refresh_token))
      expect(rolled.status).toBe(200)
      const last = tokens(yield* Effect.promise(() => rolled.json()))
      yield* advance(refreshTokenExpiresIn + 1)
      expect((yield* Effect.promise(() => refresh(last.refresh_token))).status).toBe(400)
    }
  }))
}
