import { Schema } from "effect"
import { createLocalJWKSet, jwtVerify } from "jose"
import { sql } from "kysely"
import { extensionClientId, extensionRedirect, extensionResource, permitsExtensionGrant } from "./auth/extension-client.ts"
import type { Identity } from "./auth/identity.ts"

const tokenResponse = Schema.decodeUnknownSync(Schema.Struct({
  access_token: Schema.NonEmptyString,
  token_type: Schema.Literal("Bearer"),
  expires_in: Schema.Int,
  expires_at: Schema.Int,
  scope: Schema.NonEmptyString,
  account: Schema.Struct({ id: Schema.NonEmptyString, email: Schema.NonEmptyString }),
}), { onExcessProperty: "error" })

const tokenClaims = Schema.decodeUnknownSync(Schema.Struct({
  iss: Schema.NonEmptyString,
  jti: Schema.NonEmptyString,
  aud: Schema.NonEmptyString,
  sub: Schema.NonEmptyString,
  client_id: Schema.NonEmptyString,
  exp: Schema.Int,
  scope: Schema.NonEmptyString,
}))

// No response bytes leave the server until the verified grant is durable.
export async function registerConnection(auth: Identity, desk: string, origin: string, response: Response) {
  const grant = tokenResponse(await response.clone().json())
  const resource = extensionResource(desk)
  const keys = createLocalJWKSet(await auth.api.getJwks())
  const { payload } = await jwtVerify(grant.access_token, keys, {
    issuer: new URL("/api/auth", desk).href,
    audience: resource,
    typ: "at+jwt",
    requiredClaims: ["exp", "iat", "sub", "jti", "client_id", "scope"],
  })
  const claims = tokenClaims(payload)
  if (claims.client_id !== extensionClientId(desk) || claims.aud !== resource || claims.sub !== grant.account.id || claims.exp !== grant.expires_at ||
    claims.scope !== grant.scope || !permitsExtensionGrant(claims.scope.split(" "))) {
    throw new Error("Unmatched extension grant")
  }
  const installation = new URL(origin).hostname
  // Lock the issuing client until this insert finishes. A concurrent change
  // of Chrome ID either revokes this connection or prevents its insertion.
  const connection = await sql<{ jti: string }>`INSERT INTO extension_connection
    (issuer, jti, client_id, resource, account_id, installation, expires_at, state)
    SELECT ${claims.iss}, ${claims.jti}, "clientId", ${claims.aud}, ${claims.sub},
      ${installation}, to_timestamp(${claims.exp}), 'active'
    FROM "oauthClient"
    WHERE "clientId" = ${claims.client_id} AND "disabled" = false
      AND "redirectUris" @> ${JSON.stringify([extensionRedirect(origin)])}::jsonb
    FOR SHARE RETURNING jti`.execute(auth.extension.database)
  if (connection.rows.length !== 1 || connection.rows[0]?.jti !== claims.jti) throw new Error("Missing extension connection")
}
