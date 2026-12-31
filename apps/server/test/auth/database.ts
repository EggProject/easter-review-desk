import { PGlite } from "@electric-sql/pglite"
import { dataDir } from "@electric-sql/pglite-prepopulatedfs"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { once } from "node:events"
import { createConnection, createServer } from "node:net"
import { join } from "node:path"
import { Effect } from "effect"
import { openTestPostgres } from "../runtime/postgres.ts"
import { PGliteDialect } from "kysely"

export const identityDatabase = Effect.gen(function* () {
  const pglite = yield* Effect.acquireRelease(
    Effect.promise(async () => PGlite.create({ loadDataDir: await dataDir() })),
    (database) => Effect.promise(() => database.close()),
  )
  return { pglite, database: { type: "postgres" as const, dialect: new PGliteDialect({ pglite }) } }
})

// Cut the socket after the client sends a query, before PostgreSQL can answer it.
export const interruptibleDatabase = Effect.gen(function* () {
  const upstream = yield* openTestPostgres(yield* tempFolder)
  const host = yield* tempFolder
  const socket = ".s.PGSQL." + String(upstream.port)
  let interrupted = false
  const proxy = createServer((client) => {
    const server = createConnection(join(upstream.host, socket))
    const close = () => {
      client.destroy()
      server.destroy()
    }
    for (const stream of [client, server]) {
      stream.once("close", close)
      stream.once("error", close)
    }
    server.pipe(client)
    client.on("data", (chunk: Buffer) => {
      if (interrupted) {
        interrupted = false
        close()
      } else {
        server.write(chunk)
      }
    })
  })
  yield* Effect.acquireRelease(Effect.promise(async () => {
    proxy.listen(join(host, socket))
    await once(proxy, "listening")
  }), () => Effect.promise(async () => {
    const closed = once(proxy, "close")
    proxy.close()
    await closed
  }))
  return { database: { ...upstream, host }, interruptNextQuery: () => { interrupted = true } }
})
