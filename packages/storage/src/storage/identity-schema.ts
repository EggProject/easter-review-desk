import type { Table } from "./constraints.ts"
import { schemaChecksum } from "./schema.ts"

// Better Auth 1.7.32 with the desk's session name, plugins and user preferences.
export const identityTables: readonly Table[] = [
  {
    name: "user", keys: [["id"], ["email"]],
    required: ["id", "name", "email", "emailVerified", "createdAt", "updatedAt"],
  },
  {
    name: "desk_auth_session", keys: [["id"], ["token"]],
    required: ["id", "expiresAt", "token", "createdAt", "updatedAt", "userId"],
    references: [["userId", "user", "id"]],
  },
  {
    name: "account", keys: [["id"]],
    required: ["id", "accountId", "providerId", "userId", "createdAt", "updatedAt"],
    references: [["userId", "user", "id"]],
  },
  {
    name: "verification", keys: [["id"]],
    required: ["id", "identifier", "value", "expiresAt", "createdAt", "updatedAt"],
  },
  {
    name: "apikey", keys: [["id"]],
    required: ["id", "configId", "referenceId", "key", "createdAt", "updatedAt"],
  },
  {
    name: "jwks", keys: [["id"]],
    required: ["id", "publicKey", "privateKey", "createdAt"],
  },
  {
    name: "oauthClient", keys: [["id"], ["clientId"]],
    required: ["id", "clientId", "redirectUris"],
    references: [["userId", "user", "id"]],
  },
  {
    name: "oauthResource", keys: [["id"], ["identifier"]],
    required: ["id", "identifier", "name"],
  },
  {
    name: "oauthClientResource", keys: [["id"], ["clientId", "resourceId"]],
    required: ["id", "clientId", "resourceId"],
    references: [
      ["clientId", "oauthClient", "clientId"],
      ["resourceId", "oauthResource", "identifier"],
    ],
  },
  {
    name: "oauthRefreshToken", keys: [["id"], ["token"]],
    required: ["id", "token", "clientId", "userId", "expiresAt", "createdAt", "scopes"],
    references: [
      ["clientId", "oauthClient", "clientId"],
      ["sessionId", "desk_auth_session", "id"],
      ["userId", "user", "id"],
    ],
  },
  {
    name: "oauthAccessToken", keys: [["id"], ["token"]],
    required: ["id", "token", "clientId", "expiresAt", "createdAt", "scopes"],
    references: [
      ["clientId", "oauthClient", "clientId"],
      ["sessionId", "desk_auth_session", "id"],
      ["userId", "user", "id"],
      ["refreshId", "oauthRefreshToken", "id"],
    ],
  },
  {
    name: "oauthConsent", keys: [["id"]],
    required: ["id", "clientId", "scopes", "createdAt", "updatedAt"],
    references: [
      ["clientId", "oauthClient", "clientId"],
      ["userId", "user", "id"],
    ],
  },
  {
    name: "oauthClientAssertion", keys: [["id"]],
    required: ["id", "expiresAt"],
  },
]

export const identitySchema = schemaChecksum(identityTables.map(table => table.name))
export const currentIdentity = "3bc073b9b88dff7e840d97cfad656dda8626566bf77f235fec2d362cace73239"
