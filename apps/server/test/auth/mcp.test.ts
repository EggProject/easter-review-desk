import { identityDatabase } from "./database.ts"
import { randomUUID } from "node:crypto"
import { expect, it } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Effect, Schema } from "effect"
import { Sse } from "effect/encoding"
import { access } from "../../src/runtime/identity.ts"
import { identity } from "@easter-review-desk/identity/identity"
import { config } from "../../src/settings.ts"

const origin = "http://localhost"
const resource = origin + "/mcp"
const issuer = origin + "/api/auth"

const createProtectedRoute = Effect.gen(function* () {
  const { database } = yield* identityDatabase
  const secret = randomUUID()
  const auth = yield* Effect.promise(() => identity(database, origin, secret, Date.now, config))
  const route = access(auth, secret, origin, origin, async (request) => {
    expect(new URL(request.url).pathname).toBe("/api/sessions")
    return new Response(await request.text())
  }, Date.now, () => { throw new Error("Unexpected preferences change") })
  const sign = (aud: string, scope: string) => Effect.promise(async () => (await auth.api.signJWT({
    body: { payload: { iss: issuer, aud, scope, azp: randomUUID(), sub: randomUUID() } },
  })).token)
  return { route, sign }
})

const checkToolsAndOpenSession = (request: (method: string, parameters?: Record<string, unknown>) => Effect.Effect<unknown>) => Effect.gen(function* () {
  const list = Schema.decodeUnknownSync(Schema.Struct({ result: Schema.Struct({
    tools: Schema.Array(Schema.Struct({ name: Schema.String })),
  }) }))(yield* request("tools/list"))
  expect(list.result.tools.map((tool) => tool.name).sort()).toEqual([
    "decisions_search", "review_annotate", "review_follow", "review_get", "review_send",
    "review_withdraw", "session_open", "submission_assign", "submissions_list",
  ])
  const skill = JSON.stringify(yield* request("resources/read", { uri: config.mcp.skillUri }))
  expect(skill).toContain("Call session_open once")
  expect(skill).toContain("session summary")
  const opened = yield* request("tools/call", { name: "session_open", arguments: {} })
  expect(opened, JSON.stringify(opened)).toHaveProperty("result.structuredContent.session_id", expect.stringMatching(/\S/))
})

it.effect("publishes OAuth metadata and checks bearer claims before SDK discovery", () => Effect.gen(function* () {
  const { route, sign } = yield* createProtectedRoute
  const get = (path: string) => Effect.gen(function* () {
    const response = yield* route(new Request(origin + path), path)
    expect(response?.status).toBe(200)
    if (!response) throw new Error("Missing discovery response")
    const value: unknown = yield* Effect.promise(() => response.json())
    return value
  })
  const discover = (token?: string, version: string = config.mcp.protocolVersion, method = "server/discover", extra: Record<string, unknown> = {}) => Effect.gen(function* () {
    const params = { ...extra, _meta: { [PROTOCOL_VERSION_META_KEY]: version, [CLIENT_CAPABILITIES_META_KEY]: {} } }
    const response = yield* route(new Request(resource, {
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
  yield* checkToolsAndOpenSession(rpc)
  const unsupported = yield* discover(token, "2027-01-01")
  expect(yield* Effect.promise(() => unsupported.json())).toMatchObject({
    error: { code: -32022, data: { requested: "2027-01-01", supported: [config.mcp.protocolVersion] } },
  })
}))

it.effect("authenticates Codex, reads the skill and opens a Review Desk session on MCP 2025-06-18", () => Effect.gen(function* () {
  const { route, sign } = yield* createProtectedRoute
  const protocolVersion = "2025-06-18"
  const post = (message: Record<string, unknown>, token?: string) => Effect.gen(function* () {
    const response = yield* route(new Request(resource, {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json, text/event-stream",
        ...(message.method === "initialize" ? {} : { "mcp-protocol-version": protocolVersion }),
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", ...message }),
    }), "/mcp")
    if (!response) throw new Error("Missing MCP response")
    return response
  })
  const readMessage = (response: Response) => Effect.promise(async () => {
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/event-stream")
    const messages: unknown[] = []
    const parser = Sse.makeParser((event) => {
      if (event._tag === "Event") messages.push(JSON.parse(event.data))
    })
    expect(parser.feed(await response.text())).toBeUndefined()
    expect(messages).toHaveLength(1)
    return messages[0]
  })
  const initialize = {
    id: 1, method: "initialize",
    params: { protocolVersion, capabilities: {}, clientInfo: { name: "codex", version: "0.179.0" } },
  }
  const challenge = yield* post(initialize)
  expect(challenge.status).toBe(401)
  expect(challenge.headers.get("www-authenticate")).toContain(origin + "/.well-known/oauth-protected-resource/mcp")
  const denied = yield* post(initialize, yield* sign(resource, "offline_access"))
  expect(denied.status).toBe(403)
  expect(denied.headers.get("www-authenticate")).toContain("insufficient_scope")
  const token = yield* sign(resource, config.mcp.scope)
  const handshake = yield* post(initialize, token)
  expect(handshake.headers.has("mcp-session-id")).toBe(false)
  expect(yield* readMessage(handshake)).toMatchObject({
    jsonrpc: "2.0", id: 1, result: { protocolVersion, capabilities: { tools: {}, resources: {} } },
  })
  const notification = yield* post({ method: "notifications/initialized" }, token)
  expect(notification.status).toBe(202)
  expect(yield* Effect.promise(() => notification.text())).toBe("")
  yield* checkToolsAndOpenSession((method, params) => Effect.gen(function* () {
    const reply = yield* post({ id: method, method, params }, token)
    const value = yield* readMessage(reply)
    expect(value).toMatchObject({ jsonrpc: "2.0", id: method })
    return value
  }))
}))
