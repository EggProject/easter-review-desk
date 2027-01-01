import { identityDatabase } from "./database.ts"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { access } from "../../src/runtime/identity.ts"
import { identity, type Identity } from "@easter-review-desk/identity/identity"
import { config } from "../../src/settings.ts"

export const origin = "http://localhost"
export const issuer = origin + "/api/auth"
export const extensionClientId = "review-desk-extension@" + origin
export const extensionResource = origin + "/api/extension"
export const extensionScopes = ["extension:submit", "extension:events", "extension:theme", "extension:draft-image-limit"] as const
export const [installedOrigin, unpackedOrigin] = config.auth.extensionOrigins
export const installedRedirect = `https://${installedOrigin.slice("chrome-extension://".length)}.chromiumapp.org/`
export const unpackedRedirect = `https://${unpackedOrigin.slice("chrome-extension://".length)}.chromiumapp.org/`
export const extensionRedirects = [installedRedirect, unpackedRedirect]
const required = Schema.decodeUnknownSync(Schema.NonEmptyString)
const redirected = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.URLFromString }))
export const extensionToken = Schema.decodeUnknownSync(Schema.Struct({
  access_token: Schema.NonEmptyString,
  token_type: Schema.Literal("Bearer"),
  expires_in: Schema.Int,
  expires_at: Schema.Int,
  scope: Schema.NonEmptyString,
  account: Schema.Struct({ id: Schema.NonEmptyString, email: Schema.NonEmptyString }),
}), { onExcessProperty: "error" })

export const createProtectedRoute = Effect.gen(function* () {
  const { pglite, database } = yield* identityDatabase
  const secret = randomUUID()
  const auth = yield* Effect.promise(() => identity(database, origin, secret, Date.now, config))
  const route = access(auth, secret, origin, origin, async (request) => {
    expect(new URL(request.url).pathname).toBe("/api/sessions")
    return new Response(await request.text())
  }, Date.now, () => { throw new Error("Unexpected preferences change") })
  const sign = (aud: string, scope: string) => Effect.promise(async () => (await auth.api.signJWT({
    body: { payload: { iss: issuer, aud, scope, azp: randomUUID(), sub: randomUUID() } },
  })).token)
  return { route, sign, auth, pglite, database, secret }
})

export const createReader = (auth: Identity) => Effect.promise(async () => {
  const account = { email: randomUUID() + "@example.invalid", password: randomUUID() }
  const created = await auth.api.createUser({ body: { ...account, name: "Reader", role: "admin" } })
  const signed = await auth.api.signInEmail({ body: account, asResponse: true })
  const header = signed.headers.get("set-cookie")
  if (!header) throw new Error("Missing session cookie")
  return { user: created.user, cookie: required(header.split(";")[0]) }
})

export const grantAuthorizationCode = (auth: Identity, cookie: string, request: {
  clientId: string
  redirectUri: string
  scope: string
  resource: string
}) => Effect.promise(async () => {
  const verifier = randomBytes(32).toString("base64url")
  const query = new URLSearchParams({
    client_id: request.clientId,
    redirect_uri: request.redirectUri,
    response_type: "code",
    scope: request.scope,
    resource: request.resource,
    state: randomUUID(),
    prompt: "consent",
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  })
  const consent = await auth.handler(new Request(origin + "/api/auth/oauth2/authorize?" + query.toString(), { headers: { cookie } }))
  const location = consent.headers.get("location")
  if (!location) throw new Error("Missing consent redirect")
  const target = new URL(location, origin)
  expect(target.pathname).toBe("/consent")
  const decision = await auth.handler(new Request(origin + "/api/auth/oauth2/consent", {
    method: "POST", headers: { cookie, origin, "content-type": "application/json" },
    body: JSON.stringify({ accept: true, oauth_query: target.search.slice(1) }),
  }))
  const callback = redirected(await decision.json()).url
  expect(callback.origin + callback.pathname).toBe(request.redirectUri)
  expect(callback.searchParams.get("state")).toBe(query.get("state"))
  return { code: required(callback.searchParams.get("code")), verifier }
})

export const extensionFields = Effect.fnUntraced(function* (
  auth: Identity, cookie: string, redirectUri: string = installedRedirect, scopes: readonly string[] = extensionScopes,
) {
  const grant = yield* grantAuthorizationCode(auth, cookie, {
    clientId: extensionClientId, redirectUri, scope: scopes.join(" "), resource: extensionResource,
  })
  return new URLSearchParams({
    grant_type: "authorization_code", client_id: extensionClientId, resource: extensionResource,
    redirect_uri: redirectUri, code: grant.code, code_verifier: grant.verifier,
  })
})

const tokenPath = "/api/auth/oauth2/token"

export const exchangeToken = Effect.fnUntraced(function* (
  route: ReturnType<typeof access>, body: URLSearchParams | string, headers: HeadersInit = {},
) {
  const response = yield* route(new Request(origin + tokenPath, { method: "POST", headers, body }), tokenPath)
  if (!response) throw new Error("Missing token response")
  return response
})
