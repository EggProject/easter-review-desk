import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { attemptSchema, attemptTable, currentAttempts } from "./attempt-migration.ts"
import { tables, validateConstraints, validateTables } from "./constraints.ts"
import { extensionConnectionSchema, extensionConnectionTable } from "./extension-connection-migration.ts"
import { invalidHistory } from "./history.ts"
import { currentIdentity, identitySchema, identityTables } from "./identity-schema.ts"
import { validateData } from "./migration-data.ts"
import type { ReleasedMigration } from "./release.ts"
import { emptySchema, schemaChecksum } from "./schema.ts"

const owned = [...tables.map(table => table.name), "follow_comments", "follow_decision"]

// Signatures of the empty schema and each successive prefix of the released SQL.
const schemas = [
  emptySchema,
  "545113eaa0bbd02a4f337b431717a8e2f51057d3bae8e1211488442c286f54bd",
  "a7d66fb9171115881f4368faaf4cfee50f86d4b37ea535ece9e3935aa62bc9e3",
  "7d8151708cc16f008f59d6e29628455d1a313484f4bf8265ddad947550d798b8",
  "eafe6e1c233c6559733953ac2d0a45902a9adfe9ec5663277ca56ede2a491273",
  "400a69a0b72cf00589d85fa53079316ed8b3e7a6b86efdb009c6ff34adcdd080",
  "2c80810e358c1b28dd767241fcb667dc434d10b78efcb68aeee9186d37a2cf34",
  "110cb998840083d9f728f46349c121aee5549ca8f15296943b4e71430d064a67",
  "5fb6978a335f1b8af1323957d8ab31414469f4c053d9b64c33e5c1bd974113d4",
  "ec32b7e7d791c5aba9fe66fff6138e1fb62aaa16525bb5bae04b1a042efc4b07",
  "ec32b7e7d791c5aba9fe66fff6138e1fb62aaa16525bb5bae04b1a042efc4b07",
  "1aa25192df257767a9ccff12fd55830437536d9b36bc8c8fcc849b5dac49d5cd",
  "1aa25192df257767a9ccff12fd55830437536d9b36bc8c8fcc849b5dac49d5cd",
]

export const validateSchema = Effect.fnUntraced(function* (version: number) {
  const signature = yield* schemaChecksum(owned)
  if (signature !== schemas[Math.min(version, 12)]) {
    return yield* invalidHistory(`Unexpected schema after migration ${String(version)}`, version)
  }
  if (version >= 13 && (yield* identitySchema) !== currentIdentity) {
    return yield* invalidHistory("Unexpected schema after migration 13 (better-auth)", 13)
  }
  if (version >= 14 && (yield* attemptSchema) !== currentAttempts) {
    return yield* invalidHistory("Unexpected schema after migration 14 (login-attempts)", 14)
  }
  if (version >= 16 && (yield* extensionConnectionSchema) !== "257f1b9153045377d2b5892694476eea89dde0594b796b7e50bbc499dbc27c54") {
    return yield* invalidHistory("Unexpected schema after migration 16 (extension-connection)", 16)
  }
})

export const validateRows = Effect.fnUntraced(function* (completed: readonly ReleasedMigration[], verified: number | "legacy") {
  yield* validateConstraints(completed.length)
  if (completed.length >= 13) yield* validateTables(13, identityTables)
  if (completed.length >= 14) yield* validateTables(14, [attemptTable])
  if (completed.length >= 16) {
    yield* validateTables(16, [extensionConnectionTable])
    const sql = yield* SqlClient.SqlClient
    if ((yield* sql`SELECT 1 FROM extension_connection c WHERE NOT EXISTS (
      SELECT 1 FROM "oauthClientResource" r WHERE r."clientId" = c.client_id AND r."resourceId" = c.resource
    ) LIMIT 1`).length) return yield* invalidHistory("Invalid extension connection resource after migration 16", 16)
  }
  // New uploads may contain explicit zero regions after the conversion.
  if (verified === "legacy") yield* validateData(completed, true)
  else if (verified < completed.length) yield* validateData(completed.slice(verified), false)
})
