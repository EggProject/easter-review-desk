import { randomBytes } from "node:crypto"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  createProtectedRoute, createReader, exchangeToken, extensionClientId, extensionFields, installedOrigin, origin,
  unpackedOrigin, unpackedRedirect,
} from "./extension-grant.ts"

const installed = { origin: installedOrigin }

const expectRefusal = Effect.fnUntraced(function* (response: Response) {
  expect(response.status).toBe(400)
  const result = yield* Effect.promise(() => response.text())
  expect(result.includes("access_token")).toBe(false)
  expect(result.includes("account")).toBe(false)
})

it.live("checks the origin, client, resource, callback and unique form fields before redeeming a grant", () =>
  Effect.scoped(Effect.gen(function* () {
    const { route, auth, pglite } = yield* createProtectedRoute
    const { cookie } = yield* createReader(auth)
    const fields = yield* extensionFields(auth, cookie)
    for (const source of [undefined, origin, "null", "chrome-extension://" + "c".repeat(32), unpackedOrigin]) {
      yield* expectRefusal(yield* exchangeToken(route, fields, source ? { origin: source } : {}))
    }
    for (const [name, value] of [
      ["grant_type", "refresh_token"], ["client_id", "foreign-client"], ["resource", origin + "/mcp"],
      ["redirect_uri", "https://example.invalid/"], ["code", ""], ["code_verifier", "short"],
      ["code_verifier", "a".repeat(129)], ["code_verifier", "!".repeat(43)], ["scope", "offline_access"],
    ] as const) {
      const wrong = new URLSearchParams(fields)
      wrong.set(name, value)
      yield* expectRefusal(yield* exchangeToken(route, wrong, installed))
      const missing = new URLSearchParams(fields)
      missing.delete(name)
      if (fields.has(name)) yield* expectRefusal(yield* exchangeToken(route, missing, installed))
      const duplicate = new URLSearchParams(fields)
      duplicate.append(name, value)
      yield* expectRefusal(yield* exchangeToken(route, duplicate, installed))
    }
    const basicFields = new URLSearchParams(fields)
    basicFields.delete("client_id")
    const basic = yield* exchangeToken(route, basicFields, {
      authorization: "Basic " + btoa(encodeURIComponent(extensionClientId) + ":"),
    })
    expect(basic.status).toBe(401)
    const refused = yield* Effect.promise(() => basic.text())
    expect(refused.includes("access_token")).toBe(false)
    expect(refused.includes("account")).toBe(false)
    const unsupported = yield* exchangeToken(route, fields, { ...installed, dpop: "not-an-extension-header" })
    expect(unsupported.status).toBe(400)
    expect(yield* Effect.promise(() => unsupported.text())).toBe('{"error":"invalid_request"}')
    yield* expectRefusal(yield* exchangeToken(route, fields, { ...installed, cookie }))
    yield* expectRefusal(yield* exchangeToken(route, fields, { ...installed, authorization: "Bearer invalid" }))
    yield* expectRefusal(yield* exchangeToken(route, fields.toString(), { ...installed, "content-type": "application/json" }))
    expect((yield* exchangeToken(route, fields, { ...installed, "x-api-key": "invalid" })).status).toBe(401)
    expect((yield* Effect.promise(() => pglite.query("SELECT 1 FROM extension_connection"))).rows).toHaveLength(0)
    expect((yield* exchangeToken(route, fields, installed)).status).toBe(200)
  })))

it.live("requires the S256 proof and callback of the initial authorization, even between registered builds", () =>
  Effect.scoped(Effect.gen(function* () {
    const { route, auth, pglite } = yield* createProtectedRoute
    const { cookie } = yield* createReader(auth)
    const wrongVerifier = yield* extensionFields(auth, cookie)
    wrongVerifier.set("code_verifier", randomBytes(32).toString("base64url"))
    yield* expectRefusal(yield* exchangeToken(route, wrongVerifier, installed))
    const wrongCallback = yield* extensionFields(auth, cookie)
    wrongCallback.set("redirect_uri", unpackedRedirect)
    yield* expectRefusal(yield* exchangeToken(route, wrongCallback, { origin: unpackedOrigin }))
    expect((yield* Effect.promise(() => pglite.query("SELECT 1 FROM extension_connection"))).rows).toHaveLength(0)
  })))

it.live("withholds the token when PostgreSQL rejects or skips the connection insert and refuses a replay", () =>
  Effect.scoped(Effect.gen(function* () {
    const { route, auth, pglite } = yield* createProtectedRoute
    const { cookie } = yield* createReader(auth)
    yield* Effect.promise(() => pglite.exec(`
      CREATE FUNCTION skip_connection() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN NULL; END $$;
      CREATE TRIGGER skip_connection BEFORE INSERT ON extension_connection FOR EACH ROW EXECUTE FUNCTION skip_connection();
    `))
    for (const scenario of ["skip", "reject"]) {
      if (scenario === "reject") yield* Effect.promise(() => pglite.exec(`
        DROP TRIGGER skip_connection ON extension_connection;
        ALTER TABLE extension_connection ADD CONSTRAINT refuse_write CHECK (false);
      `))
      const fields = yield* extensionFields(auth, cookie)
      const failed = yield* exchangeToken(route, fields, installed)
      expect(failed.status).toBe(500)
      expect(failed.headers.get("cache-control")).toBe("no-store")
      expect(yield* Effect.promise(() => failed.text())).toBe('{"error":"server_error"}')
      yield* expectRefusal(yield* exchangeToken(route, fields, installed))
      expect((yield* Effect.promise(() => pglite.query("SELECT 1 FROM extension_connection"))).rows).toHaveLength(0)
    }
  })))
