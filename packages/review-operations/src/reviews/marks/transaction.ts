import { StorageSettings } from "@easter-review-desk/storage/settings"
import { join } from "node:path"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { IntakeFolder } from "../intake/save.ts"
import { writeTransaction } from "../../write-transaction.ts"

export interface MarkCaptures {
  readonly folder: string
  readonly record: (name: string) => void
}

export const withMarkTransaction = Effect.fnUntraced(function* <A, E, R>(
  write: (captures: MarkCaptures) => Effect.Effect<A, E, R>,
) {
  const { storage } = yield* StorageSettings
  const sql = yield* SqlClient.SqlClient
  const fs = yield* FileSystem.FileSystem
  const folder = yield* IntakeFolder
  const names: Array<string> = []
  const discardFreshFiles = () => Effect.forEach(names,
    (name) => fs.remove(join(folder, storage.media, name), { force: true }).pipe(Effect.orDie), { discard: true })
  return yield* writeTransaction(sql, write({ folder, record: (name) => { names.push(name) } }), discardFreshFiles)
})
