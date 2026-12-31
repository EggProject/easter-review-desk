import { createHash } from "node:crypto"
import { Schema } from "effect"
import { Migrator, type SqlError } from "effect/sql"
import type { ReleasedMigration } from "./release.ts"

export const historyEntry = Schema.Struct({
  id: Schema.Int,
  name: Schema.NonEmptyString,
  created: Schema.NonEmptyString,
  checksum: Schema.NullOr(Schema.String),
})
export type HistoryEntry = typeof historyEntry.Type

export const metadata = Schema.Struct({ version: Schema.Literal(1), adopted: Schema.Int, digest: Schema.String })

export type History = {
  readonly entries: readonly HistoryEntry[]
} & (
  | { readonly schema: "empty" | "legacy" }
  | { readonly schema: "current"; readonly metadata: typeof metadata.Type }
)

// Keep the public diagnostic independent of the exception message and the driver's cause.
export class MigrationFailure extends Migrator.MigrationError {
  readonly version: number | null
  readonly reason: SqlError.SqlErrorReason["_tag"] | null

  constructor(
    version: number | null,
    error: ConstructorParameters<typeof Migrator.MigrationError>[0],
    reason: SqlError.SqlErrorReason["_tag"] | null = null,
  ) {
    super(error)
    this.version = version
    this.reason = reason
  }
}

export const invalidHistory = (message: string, version: number | null = null) =>
  new MigrationFailure(version, { kind: "BadState", message })

// Include the boundary and timestamps so deleting the last step or moving the boundary is detectable.
export const historyDigest = (adopted: number, entries: readonly HistoryEntry[]) => createHash("sha256")
  .update(JSON.stringify([adopted, entries.map(row => [row.id, row.name, row.created, row.checksum])]))
  .digest("hex")

export function checkHistory(history: History, migrations: readonly ReleasedMigration[]) {
  const { entries } = history
  const adopted = history.schema === "current" ? history.metadata.adopted : entries.length
  if (adopted < 0 || adopted > entries.length || adopted > 12) return invalidHistory("Invalid migration adoption boundary")
  for (const [position, row] of entries.entries()) {
    const expected = migrations[position]
    if (!expected || expected.id !== row.id || expected.name !== row.name) {
      return invalidHistory(`Unexpected migration at position ${String(position + 1)}`, position + 1)
    }
    if (row.checksum !== (position < adopted ? null : expected.checksum)) {
      return invalidHistory(`Invalid checksum for migration ${String(expected.id)} (${expected.name})`, expected.id)
    }
  }
  if (history.schema === "current" && history.metadata.digest !== historyDigest(adopted, entries)) {
    return invalidHistory("The recorded migration history or adoption boundary changed")
  }
  return adopted
}
