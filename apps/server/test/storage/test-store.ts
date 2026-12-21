import { config, storage } from "../../src/config.ts"
import { join } from "node:path"
import { PgliteClient, PgliteMigrator } from "@effect/sql-pglite"
import { dataDir as initializedCluster } from "@electric-sql/pglite-prepopulatedfs"
import { Effect, Layer } from "effect"
import { requireCollation } from "../../src/storage/collation.ts"
import { StoreMigrator } from "../../src/storage/migrator.ts"
import { openStore, storeLayer } from "../../src/storage/store.ts"

const { database } = config.tests

// A fresh cluster uses the pinned release's prebuilt data instead of running initdb.
const client = () => Layer.unwrap(Effect.map(Effect.promise(initializedCluster),
  (loadDataDir) => PgliteClient.layer({ loadDataDir })))

// Reopening fixtures persist the complete PostgreSQL cluster across scopes and Bun processes.
// One archive avoids extracting and removing a thousand files for each temporary database.
const archive = (folder: string) => PgliteClient.layerFrom(Effect.gen(function* () {
  const file = Bun.file(join(folder, database.pgliteDirectory, "cluster.tar"))
  const loadDataDir = yield* Effect.promise(async () => {
    if (await file.exists()) return file
    const initial = await initializedCluster()
    await Bun.write(file, initial)
    return initial
  })
  const connection = yield* PgliteClient.make({ loadDataDir })
  yield* Effect.addFinalizer(() => Effect.promise(async () => {
    await Bun.write(file, await connection.pglite.dumpDataDir("none"))
  }))
  return connection
}))

const pglite = (layer: ReturnType<typeof client>) => Layer.mergeAll(
  Layer.effectDiscard(requireCollation),
  Layer.succeed(StoreMigrator, StoreMigrator.of({ run: PgliteMigrator.run })),
).pipe(Layer.provideMerge(layer))

export const sqliteTestStore = (folder: string) => storeLayer(folder, { driver: "sqlite" })
export const pgliteTestStore = (folder: string) => openStore(folder, () => pglite(client()))

// The test script runs every storage test once per dialect; the variable selects PGlite.
const selected = process.env[database.variable]
if (selected !== undefined && selected !== database.pglite) throw new Error(`${database.variable} must be unset or ${database.pglite}`)
export const testDialect = selected === undefined ? "sqlite" : "pg"

export const testStore = (folder: string) => selected === undefined ? sqliteTestStore(folder) : openStore(folder, () => pglite(archive(folder)))

// Single-scope fixtures never reopen their cluster. Media still uses the real temporary folder.
export const transientTestStore = (folder: string) => selected === undefined ? sqliteTestStore(folder) : pgliteTestStore(folder)

// Where the selected test database keeps its data: the SQLite file or the PGlite folder.
export const storedDatabase = (folder: string) => selected === undefined
  ? { path: join(folder, storage.database), type: "File" }
  : { path: join(folder, database.pgliteDirectory), type: "Directory" }
