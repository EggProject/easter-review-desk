import { PGlite } from "@electric-sql/pglite"
import { dataDir } from "@electric-sql/pglite-prepopulatedfs"
import { Effect } from "effect"
import { PGliteDialect } from "kysely"

export const identityDatabase = Effect.gen(function* () {
  const pglite = yield* Effect.acquireRelease(
    Effect.promise(async () => PGlite.create({ loadDataDir: await dataDir() })),
    (database) => Effect.promise(() => database.close()),
  )
  return { pglite, database: { type: "postgres" as const, dialect: new PGliteDialect({ pglite }) } }
})
