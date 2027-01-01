import { reviewMigrations } from "@easter-review-desk/storage/migrations"
import { decodeDatabase, migrate, readSession, requireCollation, saveSession, postgresMigrator } from "@easter-review-desk/storage/storage"
import { PgliteClient } from "@effect/sql-pglite"
import { dataDir } from "@electric-sql/pglite-prepopulatedfs"
import { expect, it } from "@effect/vitest"
import { Effect, Layer, Result } from "effect"

it.effect("accepts PostgreSQL host names and sockets and rejects malformed connection settings", () => Effect.gen(function* () {
  const valid = { host: "db.example", port: "5432", database: "desk", user: "desk", passwordFile: "credentials" }
  for (const host of ["db.example", "127.0.0.1", "::1", "/run/postgresql"]) {
    expect(yield* decodeDatabase({ ...valid, host })).toStrictEqual({ ...valid, host, port: 5432 })
  }
  for (const invalid of [{ host: "user@db.example" }, { host: "/bad\0path" }, { passwordFile: " " },
    { user: undefined }, { database: "" }, { port: "0" }, { port: "65536" }, { port: "1.1" }]) {
    expect(Result.isFailure(yield* Effect.result(decodeDatabase({ ...valid, ...invalid })))).toBe(true)
  }
}))

it.live("applies every store migration once and keeps an announced session across the second run", () => Effect.gen(function* () {
  yield* requireCollation
  const migrations = reviewMigrations(() => Effect.die("Unexpected archived batch on an empty store"),
    "d90a6e538296034046d58bc29f6e4ee10836358becc587f30ea329a622159fc9")
  const first = yield* migrate(migrations)
  expect(first.map(([number]) => number)).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])
  expect(yield* readSession("shared")).toBeUndefined()
  for (let attempt = 0; attempt < 2; attempt++) expect(yield* saveSession("shared")).toEqual({ id: "shared" })
  expect(yield* migrate(migrations)).toStrictEqual([])
  expect(yield* readSession("shared")).toStrictEqual({ id: "shared" })
}).pipe(
  Effect.provide(postgresMigrator),
  Effect.provide(Layer.unwrap(Effect.map(Effect.promise(dataDir), (loadDataDir) => PgliteClient.layer({ loadDataDir })))),
))
