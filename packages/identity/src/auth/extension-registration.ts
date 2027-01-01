import { randomUUID } from "node:crypto"
import { sql, type Kysely } from "kysely"
import { extensionClientId as clientForDesk, extensionRedirect, extensionResource, extensionScopes } from "./extension-client.ts"

const clientName = "Review Desk extension"

export async function registerExtensionClient(
  database: Kysely<unknown>,
  desk: string,
  origins: readonly [string, string],
) {
  const extensionClientId = clientForDesk(desk)
  const resourceIdentifier = extensionResource(desk)
  const redirectUris = [extensionRedirect(origins[0]), extensionRedirect(origins[1])]
  const scopesJson = JSON.stringify(extensionScopes)
  const redirectUrisJson = JSON.stringify(redirectUris)
  const emptyJson = JSON.stringify([])
  const grantTypesJson = JSON.stringify(["authorization_code"])
  const responseTypesJson = JSON.stringify(["code"])

  await database.transaction().execute(async (transaction) => {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended('review_desk.extension_oauth_client', 0))`.execute(transaction)

    const resource = await sql<{ identifier: string }>`
      SELECT "identifier" FROM "oauthResource"
      WHERE "identifier" = ${resourceIdentifier}
        AND "disabled" IS NOT TRUE
        AND jsonb_typeof("allowedScopes") = 'array'
        AND "allowedScopes" @> ${scopesJson}::jsonb
        AND "allowedScopes" <@ ${scopesJson}::jsonb
        AND jsonb_array_length("allowedScopes") = ${extensionScopes.length}
    `.execute(transaction)
    if (resource.rows.length !== 1) throw new Error("Extension OAuth resource is not configured as required")

    const existingLinks = await sql<{ clientId: string; resourceId: string }>`
      SELECT "clientId", "resourceId" FROM "oauthClientResource"
      WHERE "clientId" = ${extensionClientId} OR "resourceId" = ${resourceIdentifier}
    `.execute(transaction)
    if (existingLinks.rows.length > 1 || existingLinks.rows.some((link) =>
      link.clientId !== extensionClientId || link.resourceId !== resourceIdentifier)) {
      throw new Error("Extension OAuth client has an unexpected resource link")
    }

    await sql`
      INSERT INTO "oauthClient" (
        "id", "clientId", "disabled", "skipConsent", "scopes", "clientCredentialsScopes",
        "createdAt", "updatedAt", "name", "redirectUris", "tokenEndpointAuthMethod",
        "applicationType", "grantTypes", "responseTypes", "requirePKCE", "dpopBoundAccessTokens"
      ) VALUES (
        ${randomUUID()}, ${extensionClientId}, ${false}, ${false},
        ${scopesJson}::jsonb, ${emptyJson}::jsonb,
        NOW(), NOW(), ${clientName}, ${redirectUrisJson}::jsonb, 'none',
        'web', ${grantTypesJson}::jsonb, ${responseTypesJson}::jsonb,
        ${true}, ${false}
      )
      ON CONFLICT ("clientId") DO NOTHING
    `.execute(transaction)

    const client = await sql<{ clientId: string }>`
      SELECT "clientId" FROM "oauthClient"
      WHERE "clientId" = ${extensionClientId}
        AND "clientSecret" IS NULL
        AND "clientDiscoveryId" IS NULL
        AND "disabled" = ${false}
        AND "skipConsent" = ${false}
        AND "enableEndSession" IS NULL
        AND "subjectType" IS NULL
        AND jsonb_typeof("scopes") = 'array'
        AND "scopes" @> ${scopesJson}::jsonb
        AND "scopes" <@ ${scopesJson}::jsonb
        AND jsonb_array_length("scopes") = ${extensionScopes.length}
        AND "clientCredentialsScopes" = ${emptyJson}::jsonb
        AND "userId" IS NULL
        AND "name" = ${clientName}
        AND "uri" IS NULL
        AND "icon" IS NULL
        AND "contacts" IS NULL
        AND "tos" IS NULL
        AND "policy" IS NULL
        AND "softwareId" IS NULL
        AND "softwareVersion" IS NULL
        AND "softwareStatement" IS NULL
        AND jsonb_typeof("redirectUris") = 'array'
        AND "redirectUris" @> ${redirectUrisJson}::jsonb
        AND "redirectUris" <@ ${redirectUrisJson}::jsonb
        AND jsonb_array_length("redirectUris") = ${redirectUris.length}
        AND "postLogoutRedirectUris" IS NULL
        AND "backchannelLogoutUri" IS NULL
        AND "backchannelLogoutSessionRequired" IS NULL
        AND "tokenEndpointAuthMethod" = 'none'
        AND "applicationType" = 'web'
        AND "jwks" IS NULL
        AND "jwksUri" IS NULL
        AND "grantTypes" = ${grantTypesJson}::jsonb
        AND "responseTypes" = ${responseTypesJson}::jsonb
        AND "requirePKCE" = ${true}
        AND "dpopBoundAccessTokens" = ${false}
        AND "referenceId" IS NULL
        AND "metadata" IS NULL
    `.execute(transaction)
    if (client.rows.length !== 1) throw new Error("Extension OAuth client is not configured as required")

    await sql`
      INSERT INTO "oauthClientResource" ("id", "clientId", "resourceId", "metadata", "createdAt")
      VALUES (${randomUUID()}, ${extensionClientId}, ${resourceIdentifier}, NULL, NOW())
      ON CONFLICT ("clientId", "resourceId") DO NOTHING
    `.execute(transaction)

    const links = await sql<{ clientId: string; resourceId: string }>`
      SELECT "clientId", "resourceId" FROM "oauthClientResource"
      WHERE "clientId" = ${extensionClientId} OR "resourceId" = ${resourceIdentifier}
    `.execute(transaction)
    const [link] = links.rows
    if (links.rows.length !== 1 || !link || link.clientId !== extensionClientId || link.resourceId !== resourceIdentifier) {
      throw new Error("Extension OAuth client must have exactly one resource link")
    }
  })
}
