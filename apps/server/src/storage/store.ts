import { storage } from "../config.ts"
import { resolve, join } from "node:path"
import { Effect, FileSystem, Layer } from "effect"
import type { SqlClient, SqlError } from "effect/sql"
import type { DatabaseCollationUnsupported } from "./collation.ts"
import type { DatabaseConfig } from "./database.ts"
import type { StoreMigrator } from "./migrator.ts"
import { type DatabasePasswordUnreadable, type DatabaseUnavailable, postgresStore } from "./postgres.ts"
import { sqliteStore } from "./sqlite.ts"

export type Store<E = never> = Layer.Layer<SqlClient.SqlClient | StoreMigrator, E>
export type StoreError = SqlError.SqlError | DatabasePasswordUnreadable | DatabaseUnavailable | DatabaseCollationUnsupported

// The media folder stays in the data folder whichever database holds the records.
export const openStore = <E>(dataFolder: string, database: (folder: string) => Store<E>) => {
  const folder = resolve(dataFolder)
  return Layer.unwrap(Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    yield* fs.makeDirectory(join(folder, storage.media), { recursive: true })
    return database(folder)
  }))
}

export const storeLayer = (dataFolder: string, database: DatabaseConfig) => openStore(dataFolder, (folder): Store<StoreError> =>
  database.driver === "sqlite" ? sqliteStore(join(folder, storage.database)) : postgresStore(database))
