import { Database } from "bun:sqlite"
import { randomUUID } from "node:crypto"
import { expect, it } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Effect, Schema } from "effect"
import { access } from "../../src/auth/access.ts"
import { identity } from "../../src/auth/identity.ts"
import { config } from "../../src/config.ts"

const origin = "http://localhost"
const resource = origin + "/mcp"
const issuer = origin + "/api/auth"

it.effect("publishes OAuth metadata and checks bearer claims before SDK discovery", () => Effect.gen(function* () {
  const db = yield* Effect.acquireRelease(Effect.sync(() => new Database(":memory:")), (db) => Effect.sync(() => { db.close() }))
  const secret = randomUUID()
  const auth = yield* Effect.promise(() => identity(db, origin, secret, Date.now))
  const route = access(auth, secret, origin, origin, async (request) => {
    expect(new URL(request.url).pathname).toBe("/api/sessions")
    return new Response(await request.text())
  }, Date.now)
  const get = (path: string) => Effect.promise(async () => {
    const response = await route(new Request(origin + path), path)
    expect(response?.status).toBe(200)
    const value: unknown = await response?.json()
    return value
  })
  const discover = (token?: string, version: string = config.mcp.protocolVersion, method = "server/discover", extra: Record<string, unknown> = {}) => Effect.promise(async () => {
    const params = { ...extra, _meta: { [PROTOCOL_VERSION_META_KEY]: version, [CLIENT_CAPABILITIES_META_KEY]: {} } }
    const response = await route(new Request(resource, {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json, text/event-stream",
        ...(typeof extra.uri === "string" ? { "mcp-name": extra.uri } : typeof extra.name === "string" ? { "mcp-name": extra.name } : {}),
        "mcp-method": method, "mcp-protocol-version": version,
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }), "/mcp")
    if (!response) throw new Error("Missing MCP response")
    return response
  })
  const challenge = yield* discover()
  expect(challenge.status).toBe(401)
  const metadata = "/.well-known/oauth-protected-resource/mcp"
  expect(challenge.headers.get("www-authenticate")).toContain(origin + metadata)
  expect(yield* get(metadata)).toMatchObject({ resource, authorization_servers: [issuer] })
  expect(yield* get("/.well-known/oauth-authorization-server/api/auth")).toMatchObject({
    issuer, authorization_endpoint: issuer + "/oauth2/authorize", token_endpoint: issuer + "/oauth2/token",
    response_types_supported: ["code"],
    code_challenge_methods_supported: ["S256"],
    client_id_metadata_document_supported: true,
  })
  const sign = (aud: string, scope: string) => Effect.promise(async () => (await auth.api.signJWT({
    body: { payload: { iss: issuer, aud, scope, azp: randomUUID(), sub: randomUUID() } },
  })).token)
  const token = yield* sign(resource, config.mcp.scope)
  expect((yield* discover("opaque")).status).toBe(401)
  expect((yield* discover(token + "bad")).status).toBe(401)
  expect((yield* discover(yield* sign(origin, config.mcp.scope))).status).toBe(401)
  const denied = yield* discover(yield* sign(resource, "offline_access"))
  expect(denied.status).toBe(403)
  expect(denied.headers.get("www-authenticate")).toContain("insufficient_scope")
  const response = yield* discover(token)
  expect(yield* Effect.promise(() => response.json())).toMatchObject({
    result: { supportedVersions: [config.mcp.protocolVersion] },
  })
  const rpc = (method: string, extra?: Record<string, unknown>) => Effect.gen(function* () {
    const reply = yield* discover(token, undefined, method, extra)
    const value: unknown = yield* Effect.promise(() => reply.json())
    return value
  })
  const list = Schema.decodeUnknownSync(Schema.Struct({ result: Schema.Struct({
    tools: Schema.Array(Schema.Struct({ name: Schema.String })),
  }) }))(yield* rpc("tools/list"))
  expect(list.result.tools.map((tool) => tool.name).sort()).toEqual([
    "decisions_search", "review_annotate", "review_follow", "review_get", "review_send",
    "review_withdraw", "session_open", "submission_assign", "submissions_list",
  ])
  const skill = JSON.stringify(yield* rpc("resources/read", { uri: config.mcp.skillUri }))
  expect(skill).toContain("Call session_open once")
  expect(skill).toContain("session summary")
  const opened = yield* rpc("tools/call", { name: "session_open", arguments: {} })
  expect(opened, JSON.stringify(opened)).toHaveProperty("result.structuredContent.session_id")
  const unsupported = yield* discover(token, "2027-01-01")
  expect(yield* Effect.promise(() => unsupported.json())).toMatchObject({
    error: { code: -32022, data: { requested: "2027-01-01", supported: [config.mcp.protocolVersion] } },
  })
}))
