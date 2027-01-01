import { identityDatabase } from "./database.ts"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { expect, it } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Effect, Schema } from "effect"
import { Sse } from "effect/encoding"
import { identity } from "@easter-review-desk/identity/identity"
import { config } from "../../src/settings.ts"
import {
  createProtectedRoute, createReader, exchangeToken, extensionClientId, extensionFields, extensionRedirects,
  extensionResource, extensionScopes, extensionToken, grantAuthorizationCode, installedOrigin, installedRedirect, issuer, origin,
  unpackedOrigin, unpackedRedirect,
} from "./extension-grant.ts"

const resource = origin + "/mcp"
const required = Schema.decodeUnknownSync(Schema.NonEmptyString)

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
  const { route, sign, auth } = yield* createProtectedRoute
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
  expect(yield* get(metadata)).toMatchObject({ resource, authorization_servers: [issuer], scopes_supported: [config.mcp.scope] })
  expect(yield* get("/.well-known/oauth-authorization-server/api/auth")).toMatchObject({
    issuer, authorization_endpoint: issuer + "/oauth2/authorize", token_endpoint: issuer + "/oauth2/token",
    response_types_supported: ["code"],
    code_challenge_methods_supported: ["S256"],
    client_id_metadata_document_supported: true,
    scopes_supported: [config.mcp.scope, "offline_access"],
  })
  const { cookie } = yield* createReader(auth)
  const baseScopes = ["extension:submit", "extension:events", "extension:theme"]
  const fields = yield* extensionFields(auth, cookie, installedRedirect, baseScopes)
  const grant = yield* exchangeToken(route, fields, { origin: installedOrigin })
  expect(grant.status).toBe(200)
  const extension = extensionToken(yield* Effect.promise(() => grant.json()))
  expect(extension.scope.split(" ").sort()).toEqual([...baseScopes].sort())
  expect((yield* discover(extension.access_token)).status).toBe(401)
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

it.effect("registers the public extension OAuth client with one exclusive resource link", () => Effect.gen(function* () {
  const { pglite } = yield* createProtectedRoute
  const clients = (yield* Effect.promise(() => pglite.query<{
    clientId: string
    clientSecret: string | null
    clientDiscoveryId: string | null
    disabled: boolean | null
    skipConsent: boolean | null
    scopes: string[] | null
    clientCredentialsScopes: string[] | null
    redirectUris: string[]
    tokenEndpointAuthMethod: string | null
    applicationType: string | null
    grantTypes: string[] | null
    responseTypes: string[] | null
    requirePKCE: boolean | null
    dpopBoundAccessTokens: boolean | null
    userId: string | null
    referenceId: string | null
  }>(`SELECT "clientId", "clientSecret", "clientDiscoveryId", "disabled", "skipConsent",
      "scopes", "clientCredentialsScopes", "redirectUris", "tokenEndpointAuthMethod",
      "applicationType", "grantTypes", "responseTypes", "requirePKCE",
      "dpopBoundAccessTokens", "userId", "referenceId"
    FROM "oauthClient" WHERE "clientId" = $1`, [extensionClientId]))).rows
  expect(clients).toHaveLength(1)
  expect(clients[0]).toMatchObject({
    clientId: extensionClientId,
    clientSecret: null,
    clientDiscoveryId: null,
    disabled: false,
    skipConsent: false,
    scopes: extensionScopes,
    clientCredentialsScopes: [],
    redirectUris: extensionRedirects,
    tokenEndpointAuthMethod: "none",
    applicationType: "web",
    grantTypes: ["authorization_code"],
    responseTypes: ["code"],
    requirePKCE: true,
    dpopBoundAccessTokens: false,
    userId: null,
    referenceId: null,
  })
  const resources = (yield* Effect.promise(() => pglite.query<{
    identifier: string
    allowedScopes: string[] | null
    disabled: boolean | null
  }>(`SELECT "identifier", "allowedScopes", "disabled" FROM "oauthResource"
    WHERE "identifier" = $1`, [extensionResource]))).rows
  expect(resources).toEqual([{ identifier: extensionResource, allowedScopes: extensionScopes, disabled: false }])
  const mcpResources = (yield* Effect.promise(() => pglite.query<{ identifier: string }>(
    `SELECT "identifier" FROM "oauthResource" WHERE "identifier" = $1`, [resource]))).rows
  expect(mcpResources).toEqual([{ identifier: resource }])
  const links = (yield* Effect.promise(() => pglite.query<{ clientId: string; resourceId: string }>(
    `SELECT "clientId", "resourceId" FROM "oauthClientResource" ORDER BY "clientId", "resourceId"`))).rows
  expect(links).toEqual([{ clientId: extensionClientId, resourceId: extensionResource }])
}))

it.live("rejects incomplete or repeated extension scopes before authorization and before accepting consent", () =>
  Effect.scoped(Effect.gen(function* () {
    const { auth } = yield* createProtectedRoute
    const { cookie } = yield* createReader(auth)
    const query = new URLSearchParams({
      client_id: extensionClientId, resource: extensionResource, redirect_uri: installedRedirect,
      response_type: "code", state: randomUUID(), prompt: "consent",
      code_challenge_method: "S256", code_challenge: randomBytes(32).toString("base64url"),
    })
    const authorize = (method: "GET" | "POST") => Effect.promise(() => auth.handler(new Request(
      issuer + "/oauth2/authorize" + (method === "GET" ? "?" + query.toString() : ""),
      { method, headers: { cookie, origin }, ...(method === "POST" ? { body: query } : {}) },
    )))
    const invalidScope = Effect.fnUntraced(function* (response: Response) {
      expect(response.status).toBe(400)
      expect(response.headers.has("location")).toBe(false)
      const error: unknown = yield* Effect.promise(() => response.json())
      expect(error).toMatchObject({ error: "invalid_scope" })
    })
    for (const scope of [extensionScopes[0], [...extensionScopes, extensionScopes[1]].join(" "), ""]) {
      query.set("scope", scope)
      yield* invalidScope(yield* authorize("GET"))
      yield* invalidScope(yield* authorize("POST"))
    }
    query.set("scope", extensionScopes.join(" "))
    query.delete("resource")
    for (const method of ["GET", "POST"] as const) {
      const missing = yield* authorize(method)
      expect(missing.status).toBe(400)
      const error: unknown = yield* Effect.promise(() => missing.json())
      expect(error).toMatchObject({ error: "invalid_target" })
    }
    query.set("resource", extensionResource)
    const consent = yield* authorize("GET")
    const target = new URL(required(consent.headers.get("location")), origin)
    expect(target.pathname).toBe("/consent")
    for (const scope of [extensionScopes[0], [...extensionScopes, extensionScopes[0]].join(" ")]) {
      const response = yield* Effect.promise(() => auth.handler(new Request(issuer + "/oauth2/consent", {
        method: "POST", headers: { cookie, origin, "content-type": "application/json" },
        body: JSON.stringify({ accept: true, scope, oauth_query: target.search.slice(1) }),
      })))
      yield* invalidScope(response)
    }
  })))

it.live("rotates the unpacked callback without transferring its connections or disturbing the installed build", () =>
  Effect.scoped(Effect.gen(function* () {
    const { auth, route, database, secret, pglite } = yield* createProtectedRoute
    const { cookie } = yield* createReader(auth)
    for (const [source, redirect] of [[installedOrigin, installedRedirect], [unpackedOrigin, unpackedRedirect]] as const) {
      const fields = yield* extensionFields(auth, cookie, redirect)
      expect((yield* exchangeToken(route, fields, { origin: source })).status).toBe(200)
    }
    const next = "chrome-extension://" + "d".repeat(32)
    const replacement = { ...config, auth: { ...config.auth, extensionOrigins: [installedOrigin, next] as const } }
    const reopen = () => Effect.tryPromise(() => identity(database, origin, secret, Date.now, replacement))
    yield* Effect.promise(() => pglite.exec(`
      CREATE FUNCTION skip_revocation() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN NULL; END $$;
      CREATE TRIGGER skip_revocation BEFORE UPDATE ON extension_connection FOR EACH ROW EXECUTE FUNCTION skip_revocation();
    `))
    const failure = yield* Effect.flip(Effect.as(reopen(), "Unexpected successful callback rotation"))
    expect(failure.cause).toEqual(new Error("Extension connection revocation failed"))
    const unchanged = yield* Effect.promise(() => pglite.query(
      `SELECT "redirectUris" FROM "oauthClient" WHERE "clientId" = $1`, [extensionClientId]))
    expect(unchanged.rows).toEqual([{ redirectUris: extensionRedirects }])
    yield* Effect.promise(() => pglite.exec("DROP TRIGGER skip_revocation ON extension_connection"))
    yield* reopen()
    yield* reopen()
    const rows = yield* Effect.promise(() => pglite.query(
      `SELECT "redirectUris" FROM "oauthClient" WHERE "clientId" = $1`, [extensionClientId]))
    expect(rows.rows).toEqual([{ redirectUris: [installedRedirect, "https://" + "d".repeat(32) + ".chromiumapp.org/"] }])
    const stored = yield* Effect.promise(() => pglite.query("SELECT installation, state FROM extension_connection"))
    expect(stored.rows).toHaveLength(2)
    expect(stored.rows).toContainEqual({ installation: new URL(installedOrigin).hostname, state: "active" })
    expect(stored.rows).toContainEqual({ installation: new URL(unpackedOrigin).hostname, state: "revoked" })
  })))

it.effect("stops on foreign extension resource links without changing the stored links", () => Effect.gen(function* () {
  const { pglite, database } = yield* identityDatabase
  const secret = randomUUID()
  yield* Effect.promise(() => identity(database, origin, secret, Date.now, config))
  const readLinks = () => Effect.promise(async () => (await pglite.query<{ clientId: string; resourceId: string }>(
    `SELECT "clientId", "resourceId" FROM "oauthClientResource" ORDER BY "clientId", "resourceId"`)).rows)
  const reopen = () => Effect.flip(Effect.tryPromise({
    try: () => identity(database, origin, secret, Date.now, config),
    catch: (cause) => cause instanceof Error ? cause.message : String(cause),
  }))
  const extensionLinkId = randomUUID()
  yield* Effect.promise(() => pglite.query(
    `INSERT INTO "oauthClientResource" ("id", "clientId", "resourceId", "createdAt") VALUES ($1, $2, $3, NOW())`,
    [extensionLinkId, extensionClientId, resource],
  ))
  const withForeignResource = yield* readLinks()
  expect(withForeignResource).toHaveLength(2)
  expect(yield* reopen()).toContain("unexpected resource link")
  expect(yield* readLinks()).toEqual(withForeignResource)
  yield* Effect.promise(() => pglite.query(`DELETE FROM "oauthClientResource" WHERE "id" = $1`, [extensionLinkId]))
  yield* Effect.promise(() => pglite.query(
    `INSERT INTO "oauthClient" ("id", "clientId", "redirectUris") VALUES ($1, $2, $3::jsonb)`,
    [randomUUID(), "foreign-client", JSON.stringify(["https://foreign.invalid/callback"])],
  ))
  yield* Effect.promise(() => pglite.query(
    `INSERT INTO "oauthClientResource" ("id", "clientId", "resourceId", "createdAt") VALUES ($1, $2, $3, NOW())`,
    [randomUUID(), "foreign-client", extensionResource],
  ))
  const withForeignClient = yield* readLinks()
  expect(withForeignClient).toHaveLength(2)
  expect(yield* reopen()).toContain("unexpected resource link")
  expect(yield* readLinks()).toEqual(withForeignClient)
}))

it.effect("stops on a differently configured extension client or resource without overwriting it", () => Effect.gen(function* () {
  const { pglite, database } = yield* identityDatabase
  const secret = randomUUID()
  yield* Effect.promise(() => identity(database, origin, secret, Date.now, config))
  const reopen = () => Effect.flip(Effect.tryPromise({
    try: () => identity(database, origin, secret, Date.now, config),
    catch: (cause) => cause instanceof Error ? cause.message : String(cause),
  }))
  yield* Effect.promise(() => pglite.query(
    `UPDATE "oauthClient" SET "skipConsent" = true WHERE "clientId" = $1`, [extensionClientId]))
  expect(yield* reopen()).toContain("client")
  const client = (yield* Effect.promise(() => pglite.query<{ skipConsent: boolean | null }>(
    `SELECT "skipConsent" FROM "oauthClient" WHERE "clientId" = $1`, [extensionClientId]))).rows
  expect(client).toEqual([{ skipConsent: true }])
  yield* Effect.promise(() => pglite.query(
    `UPDATE "oauthClient" SET "skipConsent" = false WHERE "clientId" = $1`, [extensionClientId]))
  const foreignCallback = ["https://client.invalid/", installedRedirect]
  const setCallbacks = (callbacks: readonly string[]) => Effect.promise(() => pglite.query(
    `UPDATE "oauthClient" SET "redirectUris" = $1::jsonb WHERE "clientId" = $2`,
    [JSON.stringify(callbacks), extensionClientId]))
  yield* setCallbacks(foreignCallback)
  expect(yield* reopen()).toContain("client")
  const stored = yield* Effect.promise(() => pglite.query(
    `SELECT "redirectUris" FROM "oauthClient" WHERE "clientId" = $1`, [extensionClientId]))
  expect(stored.rows).toEqual([{ redirectUris: foreignCallback }])
  yield* setCallbacks(extensionRedirects)
  const extraScopes = [...extensionScopes, config.mcp.scope]
  yield* Effect.promise(() => pglite.query(
    `UPDATE "oauthResource" SET "allowedScopes" = $1::jsonb WHERE "identifier" = $2`,
    [JSON.stringify(extraScopes), extensionResource]))
  expect(yield* reopen()).toContain("resource")
  const resourceRow = (yield* Effect.promise(() => pglite.query<{ allowedScopes: string[] | null }>(
    `SELECT "allowedScopes" FROM "oauthResource" WHERE "identifier" = $1`, [extensionResource]))).rows
  expect(resourceRow).toEqual([{ allowedScopes: extraScopes }])
}))

it.effect("returns the minimal account field only for the extension authorization code grant", () => Effect.gen(function* () {
  const { auth, route } = yield* createProtectedRoute
  const { user, cookie } = yield* createReader(auth)
  const extensionResponse = yield* exchangeToken(route, yield* extensionFields(auth, cookie), { origin: installedOrigin })
  expect(extensionResponse.status).toBe(200)
  const issuedExtension = extensionToken(yield* Effect.promise(() => extensionResponse.json()))
  expect(issuedExtension.account).toEqual({ id: user.id, email: user.email })
  expect(issuedExtension.scope.split(" ").sort()).toEqual([...extensionScopes].sort())
  for (const method of ["GET", "PATCH"]) {
    const path = "/api/preferences"
    const headers = { authorization: "Bearer " + issuedExtension.access_token }
    const preferences = yield* route(new Request(origin + path, { method, headers }), path)
    expect(preferences?.status).toBe(401)
  }
  const crossResourceQuery = new URLSearchParams({
    client_id: extensionClientId,
    redirect_uri: installedRedirect,
    response_type: "code",
    scope: extensionScopes.join(" "),
    resource,
    state: randomUUID(),
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(randomBytes(32)).digest("base64url"),
  })
  const denied = yield* Effect.promise(() => auth.handler(new Request(
    origin + "/api/auth/oauth2/authorize?" + crossResourceQuery.toString(), { headers: { cookie } })))
  const deniedLocation = denied.headers.get("location")
  expect(new URL(required(deniedLocation), origin).searchParams.get("error")).toBe("invalid_target")
  const callback = "https://client.invalid/callback"
  const mcpScope = config.mcp.scope + " offline_access"
  const mcpClient = yield* Effect.promise(() => auth.api.adminCreateOAuthClient({
    headers: new Headers({ cookie }),
    body: {
      redirect_uris: [callback],
      scope: mcpScope,
      grant_types: ["authorization_code", "refresh_token"],
      token_endpoint_auth_method: "none",
      resources: [resource],
    },
  }))
  const prohibited = new URLSearchParams(crossResourceQuery)
  prohibited.set("client_id", mcpClient.client_id)
  prohibited.set("resource", extensionResource)
  prohibited.set("redirect_uri", callback)
  prohibited.set("scope", mcpScope)
  const rejection = yield* Effect.promise(() => auth.handler(new Request(
    origin + "/api/auth/oauth2/authorize?" + prohibited.toString(), { headers: { cookie } })))
  const failed = new URL(required(rejection.headers.get("location")), origin)
  expect(failed.searchParams.get("error")).toBe("invalid_target")
  expect(failed.searchParams.has("code")).toBe(false)
  const mcpGrant = yield* grantAuthorizationCode(auth, cookie, {
    clientId: mcpClient.client_id,
    redirectUri: callback,
    scope: mcpScope,
    resource,
  })
  const mcpResponse = yield* exchangeToken(route, new URLSearchParams({
    grant_type: "authorization_code",
    client_id: mcpClient.client_id,
    resource,
    redirect_uri: callback,
    code: mcpGrant.code,
    code_verifier: mcpGrant.verifier,
  }))
  expect(mcpResponse.status).toBe(200)
  const mcpBody: unknown = yield* Effect.promise(() => mcpResponse.json())
  expect(mcpBody).not.toHaveProperty("account")
  const mcpTokens = Schema.decodeUnknownSync(Schema.Struct({
    access_token: Schema.NonEmptyString,
    refresh_token: Schema.NonEmptyString,
  }))(mcpBody)
  const refreshedResponse = yield* exchangeToken(route, new URLSearchParams({
    grant_type: "refresh_token",
    client_id: mcpClient.client_id,
    resource,
    refresh_token: mcpTokens.refresh_token,
  }))
  expect(refreshedResponse.status).toBe(200)
  const refreshedBody: unknown = yield* Effect.promise(() => refreshedResponse.json())
  expect(refreshedBody).not.toHaveProperty("account")
}))
