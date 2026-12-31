import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { validateTables } from "./constraints.ts"
import { invalidHistory } from "./history.ts"
import { currentIdentity, identitySchema, identityTables } from "./identity-schema.ts"
import { emptySchema } from "./schema.ts"

const withoutPreferences = "29ad3b185df7be7584590f59203421520ae9c6b5ef35adbb8ee5651a1529893f"
const withoutLanguage = "a184bbad945a83f6062ba6b5626f6f0f174f992377f12064ebcd1c5507fa45b9"

export const identityMigration = Effect.gen(function* () {
  const signature = yield* identitySchema
  const sql = yield* SqlClient.SqlClient
  if (signature !== emptySchema) {
    if (signature !== currentIdentity && signature !== withoutPreferences && signature !== withoutLanguage) {
      return yield* invalidHistory("Unexpected Better Auth schema")
    }
    yield* validateTables(13, identityTables)
    if (signature === currentIdentity) return
    if (signature === withoutPreferences) yield* sql`ALTER TABLE "user" ADD COLUMN theme TEXT, ADD COLUMN mode TEXT`
    yield* sql`ALTER TABLE "user" ADD COLUMN language TEXT`
    return
  }

  // Frozen PostgreSQL DDL from the configured Better Auth 1.7.32 adapter.
  yield* sql`CREATE TABLE "user" (
    "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "email" TEXT NOT NULL UNIQUE,
    "emailVerified" BOOLEAN NOT NULL, "image" TEXT,
    "createdAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL, "role" TEXT, "banned" BOOLEAN,
    "banReason" TEXT, "banExpires" TIMESTAMPTZ, "theme" TEXT, "mode" TEXT, "language" TEXT
  )`
  yield* sql`CREATE TABLE "desk_auth_session" (
    "id" TEXT NOT NULL PRIMARY KEY, "expiresAt" TIMESTAMPTZ NOT NULL, "token" TEXT NOT NULL UNIQUE,
    "createdAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" TIMESTAMPTZ NOT NULL,
    "ipAddress" TEXT, "userAgent" TEXT,
    "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE, "impersonatedBy" TEXT
  )`
  yield* sql`CREATE TABLE "account" (
    "id" TEXT NOT NULL PRIMARY KEY, "accountId" TEXT NOT NULL, "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE, "accessToken" TEXT,
    "refreshToken" TEXT, "idToken" TEXT, "accessTokenExpiresAt" TIMESTAMPTZ,
    "refreshTokenExpiresAt" TIMESTAMPTZ, "scope" TEXT, "password" TEXT,
    "createdAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL, "updatedAt" TIMESTAMPTZ NOT NULL
  )`
  yield* sql`CREATE TABLE "verification" (
    "id" TEXT NOT NULL PRIMARY KEY, "identifier" TEXT NOT NULL, "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL, "createdAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
  )`
  yield* sql`CREATE TABLE "apikey" (
    "id" TEXT NOT NULL PRIMARY KEY, "configId" TEXT NOT NULL, "name" TEXT, "start" TEXT,
    "referenceId" TEXT NOT NULL, "prefix" TEXT, "key" TEXT NOT NULL, "refillInterval" INTEGER,
    "refillAmount" INTEGER, "lastRefillAt" TIMESTAMPTZ, "enabled" BOOLEAN, "rateLimitEnabled" BOOLEAN,
    "rateLimitTimeWindow" INTEGER, "rateLimitMax" INTEGER, "requestCount" INTEGER,
    "remaining" INTEGER, "lastRequest" TIMESTAMPTZ, "expiresAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL, "updatedAt" TIMESTAMPTZ NOT NULL, "permissions" TEXT,
    "metadata" TEXT
  )`
  yield* sql`CREATE TABLE "jwks" (
    "id" TEXT NOT NULL PRIMARY KEY, "publicKey" TEXT NOT NULL, "privateKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL, "expiresAt" TIMESTAMPTZ, "alg" TEXT, "crv" TEXT
  )`
  yield* sql`CREATE TABLE "oauthClient" (
    "id" TEXT NOT NULL PRIMARY KEY, "clientId" TEXT NOT NULL UNIQUE, "clientSecret" TEXT,
    "clientDiscoveryId" TEXT, "disabled" BOOLEAN, "skipConsent" BOOLEAN, "enableEndSession" BOOLEAN,
    "subjectType" TEXT, "scopes" JSONB, "clientCredentialsScopes" JSONB,
    "userId" TEXT REFERENCES "user" ("id") ON DELETE CASCADE, "createdAt" TIMESTAMPTZ,
    "updatedAt" TIMESTAMPTZ, "name" TEXT, "uri" TEXT, "icon" TEXT, "contacts" JSONB, "tos" TEXT,
    "policy" TEXT, "softwareId" TEXT, "softwareVersion" TEXT, "softwareStatement" TEXT,
    "redirectUris" JSONB NOT NULL, "postLogoutRedirectUris" JSONB, "backchannelLogoutUri" TEXT,
    "backchannelLogoutSessionRequired" BOOLEAN, "tokenEndpointAuthMethod" TEXT,
    "applicationType" TEXT, "jwks" TEXT, "jwksUri" TEXT, "grantTypes" JSONB, "responseTypes" JSONB,
    "requirePKCE" BOOLEAN, "dpopBoundAccessTokens" BOOLEAN, "referenceId" TEXT, "metadata" JSONB
  )`
  yield* sql`CREATE TABLE "oauthResource" (
    "id" TEXT NOT NULL PRIMARY KEY, "identifier" TEXT NOT NULL UNIQUE, "name" TEXT NOT NULL,
    "accessTokenTtl" INTEGER, "refreshTokenTtl" INTEGER, "signingAlgorithm" TEXT, "signingKeyId" TEXT,
    "allowedScopes" JSONB, "customClaims" JSONB, "dpopBoundAccessTokensRequired" BOOLEAN,
    "disabled" BOOLEAN, "createdAt" TIMESTAMPTZ, "updatedAt" TIMESTAMPTZ, "policyVersion" INTEGER,
    "metadata" JSONB
  )`
  yield* sql`CREATE TABLE "oauthClientResource" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL REFERENCES "oauthClient" ("clientId") ON DELETE CASCADE,
    "resourceId" TEXT NOT NULL REFERENCES "oauthResource" ("identifier") ON DELETE CASCADE,
    "metadata" JSONB, "createdAt" TIMESTAMPTZ
  )`
  yield* sql`CREATE TABLE "oauthRefreshToken" (
    "id" TEXT NOT NULL PRIMARY KEY, "token" TEXT NOT NULL UNIQUE,
    "clientId" TEXT NOT NULL REFERENCES "oauthClient" ("clientId") ON DELETE CASCADE,
    "sessionId" TEXT REFERENCES "desk_auth_session" ("id") ON DELETE SET NULL,
    "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE, "referenceId" TEXT,
    "authorizationCodeId" TEXT, "resources" JSONB, "requestedUserInfoClaims" JSONB,
    "expiresAt" TIMESTAMPTZ NOT NULL, "createdAt" TIMESTAMPTZ NOT NULL, "revoked" TIMESTAMPTZ,
    "rotatedAt" TIMESTAMPTZ, "rotationReplayResponse" TEXT, "rotationReplayExpiresAt" TIMESTAMPTZ,
    "authTime" TIMESTAMPTZ, "confirmation" JSONB, "scopes" JSONB NOT NULL
  )`
  yield* sql`CREATE TABLE "oauthAccessToken" (
    "id" TEXT NOT NULL PRIMARY KEY, "token" TEXT NOT NULL UNIQUE,
    "clientId" TEXT NOT NULL REFERENCES "oauthClient" ("clientId") ON DELETE CASCADE,
    "sessionId" TEXT REFERENCES "desk_auth_session" ("id") ON DELETE SET NULL,
    "userId" TEXT REFERENCES "user" ("id") ON DELETE CASCADE, "referenceId" TEXT,
    "authorizationCodeId" TEXT, "resources" JSONB, "requestedUserInfoClaims" JSONB,
    "refreshId" TEXT REFERENCES "oauthRefreshToken" ("id") ON DELETE CASCADE,
    "expiresAt" TIMESTAMPTZ NOT NULL, "createdAt" TIMESTAMPTZ NOT NULL, "revoked" TIMESTAMPTZ,
    "confirmation" JSONB, "scopes" JSONB NOT NULL
  )`
  yield* sql`CREATE TABLE "oauthConsent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL REFERENCES "oauthClient" ("clientId") ON DELETE CASCADE,
    "userId" TEXT REFERENCES "user" ("id") ON DELETE CASCADE, "referenceId" TEXT, "resources" JSONB,
    "requestedUserInfoClaims" JSONB, "scopes" JSONB NOT NULL, "createdAt" TIMESTAMPTZ NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL
  )`
  yield* sql`CREATE TABLE "oauthClientAssertion" (
    "id" TEXT NOT NULL PRIMARY KEY, "expiresAt" TIMESTAMPTZ NOT NULL
  )`
  yield* sql`CREATE INDEX "desk_auth_session_userId_idx" ON "desk_auth_session" ("userId")`
  yield* sql`CREATE INDEX "account_userId_idx" ON "account" ("userId")`
  yield* sql`CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier")`
  yield* sql`CREATE INDEX "apikey_configId_idx" ON "apikey" ("configId")`
  yield* sql`CREATE INDEX "apikey_referenceId_idx" ON "apikey" ("referenceId")`
  yield* sql`CREATE INDEX "apikey_key_idx" ON "apikey" ("key")`
  yield* sql`CREATE INDEX "oauthClient_userId_idx" ON "oauthClient" ("userId")`
  yield* sql`CREATE INDEX "oauthClientResource_clientId_idx" ON "oauthClientResource" ("clientId")`
  yield* sql`CREATE INDEX "oauthClientResource_resourceId_idx" ON "oauthClientResource" ("resourceId")`
  yield* sql`CREATE INDEX "oauthRefreshToken_clientId_idx" ON "oauthRefreshToken" ("clientId")`
  yield* sql`CREATE INDEX "oauthRefreshToken_sessionId_idx" ON "oauthRefreshToken" ("sessionId")`
  yield* sql`CREATE INDEX "oauthRefreshToken_userId_idx" ON "oauthRefreshToken" ("userId")`
  yield* sql`CREATE INDEX "oauthRefreshToken_authorizationCodeId_idx" ON "oauthRefreshToken" ("authorizationCodeId")`
  yield* sql`CREATE INDEX "oauthAccessToken_clientId_idx" ON "oauthAccessToken" ("clientId")`
  yield* sql`CREATE INDEX "oauthAccessToken_sessionId_idx" ON "oauthAccessToken" ("sessionId")`
  yield* sql`CREATE INDEX "oauthAccessToken_userId_idx" ON "oauthAccessToken" ("userId")`
  yield* sql`CREATE INDEX "oauthAccessToken_authorizationCodeId_idx" ON "oauthAccessToken" ("authorizationCodeId")`
  yield* sql`CREATE INDEX "oauthAccessToken_refreshId_idx" ON "oauthAccessToken" ("refreshId")`
  yield* sql`CREATE INDEX "oauthConsent_clientId_idx" ON "oauthConsent" ("clientId")`
  yield* sql`CREATE INDEX "oauthConsent_userId_idx" ON "oauthConsent" ("userId")`
  yield* sql`CREATE UNIQUE INDEX "oauthClientResource_clientId_resourceId_uidx" ON "oauthClientResource" ("clientId", "resourceId")`
})
