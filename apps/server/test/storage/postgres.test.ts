import { config, storageLayer } from "../../src/settings.ts"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Layer, Result } from "effect"
import { SqlClient } from "effect/sql"
import { int8, postgresStore, storeLayer } from "@easter-review-desk/storage/storage"
import { openTestPostgres } from "../runtime/postgres.ts"

// The production PostgreSQL store, opened without a server: each start-up failure is named at once.
const open = (folder: string, passwordFile: string) => Layer.build(storeLayer(folder, {
  host: folder, port: config.database.postgres.port,
  database: "review_desk", user: "review_desk", passwordFile,
})).pipe(Effect.scoped, Effect.flip, Effect.provide([BunFileSystem.layer, storageLayer]))

it.effect("names the password file flag when the password file is missing", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const path = join(folder, "missing-password")
  const error = yield* open(folder, path)
  expect(error._tag).toBe("DatabasePasswordUnreadable")
  expect(error.message).toBe(`--postgres-password-file: the password file ${path} is unreadable`)
})))

it.effect("refuses a password file that holds only a line break", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const path = join(folder, "password")
  yield* FileSystem.FileSystem.pipe(Effect.andThen((fs) => fs.writeFileString(path, "\r\n")), Effect.provide(BunFileSystem.layer))
  const error = yield* open(folder, path)
  expect(error._tag).toBe("DatabasePasswordUnreadable")
  expect(error.message).toBe(`--postgres-password-file: the password file ${path} is empty`)
})))

it.effect("fails with DatabaseUnavailable at once when no server listens", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const path = join(folder, "password")
  yield* FileSystem.FileSystem.pipe(Effect.andThen((fs) => fs.writeFileString(path, "secret\n")), Effect.provide(BunFileSystem.layer))
  const error = yield* open(folder, path)
  expect(error._tag).toBe("DatabaseUnavailable")
  expect(error.message).toBe(`PostgreSQL is not reachable at ${folder}:${String(config.database.postgres.port)}`)
  expect(error.message).not.toContain("secret")
})))

it("reads and writes int8 values as safe JavaScript numbers", () => {
  for (const value of [0, -1, 2 ** 31, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER]) {
    const bytes = int8.encode(value)
    if (Result.isFailure(bytes)) throw new Error(bytes.failure.message)
    expect(int8.decode(bytes.success)).toStrictEqual(Result.succeed(value))
  }
})

it.live("round-trips int8 values across the PostgreSQL client's int4 boundaries", () => Effect.gen(function* () {
  const database = yield* openTestPostgres(yield* tempFolder)
  yield* Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    yield* sql.withTransaction(Effect.gen(function* () {
      yield* sql`CREATE TEMP TABLE sample (value bigint NOT NULL) ON COMMIT DROP`
      for (const value of [2147483647, -2147483648, 2147483648, -2147483649, 1798028100000,
        Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER]) {
        expect(yield* sql`INSERT INTO sample (value) VALUES (${value}) RETURNING value`).toStrictEqual([{ value }])
      }
    }))
  }).pipe(Effect.provide(postgresStore(database)))
}))

it("refuses int8 values outside the safe integer range and malformed bytes", () => {
  expect(Result.isFailure(int8.encode(Number.MAX_SAFE_INTEGER + 1))).toBe(true)
  expect(Result.isFailure(int8.encode(BigInt(Number.MAX_SAFE_INTEGER) + 1n))).toBe(true)
  expect(Result.isFailure(int8.encode(BigInt(Number.MIN_SAFE_INTEGER) - 1n))).toBe(true)
  expect(Result.isFailure(int8.encode(0.5))).toBe(true)
  const unsafe = new Uint8Array(8)
  new DataView(unsafe.buffer).setBigInt64(0, BigInt(Number.MAX_SAFE_INTEGER) + 1n)
  expect(Result.isFailure(int8.decode(unsafe))).toBe(true)
  expect(Result.isFailure(int8.decode(new Uint8Array(4)))).toBe(true)
})
