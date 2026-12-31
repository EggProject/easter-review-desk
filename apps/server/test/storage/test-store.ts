import { config, storageLayer } from "../../src/config.ts"
import { join } from "node:path"
import { PgliteClient, PgliteMigrator } from "@effect/sql-pglite"
import { PGlite } from "@electric-sql/pglite"
import { dataDir as initializedCluster } from "@electric-sql/pglite-prepopulatedfs"
import { Effect, Layer } from "effect"
import { StoreMigrator, openStore, requireCollation } from "@easter-review-desk/storage/storage"

const { pgliteDirectory } = config.tests

// A fresh cluster uses the pinned release's prebuilt data instead of running initdb.
const client = () => Layer.unwrap(Effect.map(Effect.promise(initializedCluster),
  (loadDataDir) => PgliteClient.layer({ loadDataDir })))

// Reopening fixtures persist the complete PostgreSQL cluster across scopes and Bun processes.
// One archive avoids extracting and removing a thousand files for each temporary database.
export const openCluster = Effect.fnUntraced(function* (folder: string) {
  const file = Bun.file(join(folder, pgliteDirectory, "cluster.tar"))
  const loadDataDir = yield* Effect.promise(async () => {
    if (await file.exists()) return file
    const initial = await initializedCluster()
    await Bun.write(file, initial)
    return initial
  })
  const connection = yield* Effect.acquireRelease(
    Effect.promise(() => PGlite.create({ loadDataDir })),
    (database) => Effect.promise(() => database.close()),
  )
  yield* Effect.addFinalizer(() => Effect.promise(async () => {
    await Bun.write(file, await connection.dumpDataDir("none"))
  }))
  return connection
})

const archive = (folder: string) => Layer.unwrap(Effect.map(openCluster(folder),
  (liveClient) => PgliteClient.layer({ liveClient })))

const pglite = (layer: ReturnType<typeof client>) => Layer.mergeAll(
  Layer.effectDiscard(requireCollation),
  Layer.succeed(StoreMigrator, StoreMigrator.of({ run: PgliteMigrator.run })),
).pipe(Layer.provideMerge(layer))

export const testStore = (folder: string) => openStore(folder, pglite(archive(folder))).pipe(Layer.provideMerge(storageLayer))

// Single-scope fixtures never reopen their cluster. Media still uses the real temporary folder.
export const transientTestStore = (folder: string) => openStore(folder, pglite(client())).pipe(Layer.provideMerge(storageLayer))

export const storedDatabase = (folder: string) => ({ path: join(folder, pgliteDirectory), type: "Directory" })
