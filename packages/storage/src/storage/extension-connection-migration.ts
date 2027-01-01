import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import type { Table } from "./constraints.ts"
import { schemaChecksum } from "./schema.ts"

export const extensionConnectionTable: Table = {
  name: "extension_connection",
  required: ["issuer", "jti", "client_id", "resource", "account_id", "installation", "expires_at", "state"],
  keys: [["issuer", "jti"]],
  references: [["account_id", "user", "id"]],
}

export const extensionConnectionSchema = schemaChecksum([extensionConnectionTable.name])

export const extensionConnectionMigration = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`CREATE TABLE extension_connection (
    issuer TEXT NOT NULL CHECK (issuer <> ''),
    jti TEXT NOT NULL CHECK (jti <> ''),
    client_id TEXT NOT NULL,
    resource TEXT NOT NULL,
    account_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
    installation TEXT NOT NULL CHECK (installation ~ '^[a-p]{32}$'),
    expires_at TIMESTAMPTZ NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('active', 'revoked')),
    PRIMARY KEY (issuer, jti),
    FOREIGN KEY (client_id, resource) REFERENCES "oauthClientResource" ("clientId", "resourceId") ON DELETE CASCADE
  )`
})
