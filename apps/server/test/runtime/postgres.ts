import { randomUUID } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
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
// Closing the socket before the store writes its archive makes the next process see every commit.
export const openTestPostgres = Effect.fnUntraced(function* (folder: string) {
  const pglite = yield* openCluster(folder)
  const database = testDatabase(folder)
  yield* Effect.promise(() => writeFile(database.passwordFile, randomUUID(), { mode: 0o600 }))
  const socket = new PGLiteSocketServer({
    db: pglite, path: join(folder, ".s.PGSQL." + String(database.port)), maxConnections: config.tests.pgliteMaxConnections,
  })
  yield* Effect.acquireRelease(Effect.promise(() => socket.start()), () => Effect.promise(() => socket.stop()))
  return database
})
