import { config, storage } from "../../src/config.ts"
import { join } from "node:path"
import { BunFileSystem } from "@effect/platform-bun"
import { PgliteClient, PgliteMigrator } from "@effect/sql-pglite"
import { dataDir as initializedCluster } from "@electric-sql/pglite-prepopulatedfs"
import { Effect, FileSystem, Layer } from "effect"
import { requireCollation } from "../../src/storage/collation.ts"
import { StoreMigrator } from "../../src/storage/migrator.ts"
import { openStore, storeLayer } from "../../src/storage/store.ts"

const { database } = config.tests

// PGlite stands in for the PostgreSQL server: the same dialect inside this process, with no server.
// A new store starts from PGlite's prebuilt cluster for the pinned release instead of running initdb;
// a reopened store keeps its own cluster.
const client = (folder: string) => Layer.unwrap(Effect.gen(function* () {
  const dataDir = join(folder, database.pgliteDirectory)
  const loadDataDir = (yield* (yield* FileSystem.FileSystem).exists(dataDir)) ? undefined : yield* Effect.promise(initializedCluster)
  return PgliteClient.layer({ dataDir, loadDataDir })
})).pipe(Layer.provide(BunFileSystem.layer))

const pglite = (folder: string) => Layer.mergeAll(
  Layer.effectDiscard(requireCollation),
  Layer.succeed(StoreMigrator, StoreMigrator.of({ run: PgliteMigrator.run })),
).pipe(Layer.provideMerge(client(folder)))

export const sqliteTestStore = (folder: string) => storeLayer(folder, { driver: "sqlite" })
export const pgliteTestStore = (folder: string) => openStore(folder, pglite)

// The test script runs every storage test once per dialect; the variable selects PGlite.
const selected = process.env[database.variable]
if (selected !== undefined && selected !== database.pglite) throw new Error(`${database.variable} must be unset or ${database.pglite}`)
export const testDialect = selected === undefined ? "sqlite" : "pg"

export const testStore = (folder: string) => selected === undefined ? sqliteTestStore(folder) : pgliteTestStore(folder)

// Where the selected test database keeps its data: the SQLite file or the PGlite folder.
export const storedDatabase = (folder: string) => selected === undefined
  ? { path: join(folder, storage.database), type: "File" }
  : { path: join(folder, database.pgliteDirectory), type: "Directory" }
