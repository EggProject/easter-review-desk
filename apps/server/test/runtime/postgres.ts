import { randomUUID } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { PGlite } from "@electric-sql/pglite"
import { dataDir } from "@electric-sql/pglite-prepopulatedfs"
import { PGLiteSocketServer } from "@electric-sql/pglite-socket"
import { Effect } from "effect"
import { config } from "../../src/settings.ts"
import type { DatabaseConfig } from "@easter-review-desk/storage/storage"
import { openCluster } from "../storage/test-store.ts"

export const testDatabase = (folder: string): DatabaseConfig => ({
  host: folder, port: config.database.postgres.port, user: "postgres", database: "postgres",
  passwordFile: join(folder, config.tests.pgliteDirectory, "password"),
})

export const postgresFlags = (database: DatabaseConfig) => [
  "--postgres-host", database.host, "--postgres-port", String(database.port),
  "--postgres-database", database.database, "--postgres-user", database.user,
  "--postgres-password-file", database.passwordFile,
]

// The application, its identity pool and the test reader share one private PostgreSQL socket.
const servePostgres = Effect.fnUntraced(function* (folder: string, pglite: PGlite) {
  const database = testDatabase(folder)
  yield* Effect.promise(() => writeFile(database.passwordFile, randomUUID(), { mode: 0o600 }))
  const socket = new PGLiteSocketServer({
    db: pglite, path: join(folder, ".s.PGSQL." + String(database.port)), maxConnections: config.tests.pgliteMaxConnections,
  })
  yield* Effect.acquireRelease(Effect.promise(() => socket.start()), () => Effect.promise(() => socket.stop()))
  return database
})

export const openTestPostgres = (folder: string) =>
  Effect.flatMap(openCluster(folder), (cluster) => servePostgres(folder, cluster))

export const openTransientPostgres = Effect.fnUntraced(function* (folder: string) {
  yield* Effect.promise(() => mkdir(join(folder, config.tests.pgliteDirectory)))
  const cluster = yield* Effect.acquireRelease(
    Effect.promise(async () => PGlite.create({ loadDataDir: await dataDir() })),
    (database) => Effect.promise(() => database.close()),
  )
  return yield* servePostgres(folder, cluster)
})
