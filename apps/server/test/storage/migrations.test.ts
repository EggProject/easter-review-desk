import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations, withStore } from "./fixtures.ts"
import { migrate } from "../../src/storage/migrator.ts"

it.effect("applies ordered fixture and review migrations once across reopen", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  yield* withStore(folder, Effect.gen(function* () {
    expect((yield* Effect.exit(migrate([migrations[1], migrations[0]])))._tag).toBe("Failure")
    expect(yield* migrate(migrations)).toEqual([[1, "first"], [2, "second"], [3, "review"]])
  }))
  yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    expect(yield* migrate(migrations)).toEqual([])
    expect(yield* sql`SELECT name FROM migration_order ORDER BY rowid`).toEqual([{ name: "first" }, { name: "second" }])
    expect(yield* sql`SELECT name FROM sqlite_master WHERE name IN ('review_identity', 'review_round') ORDER BY name`).toEqual([{ name: "review_identity" }, { name: "review_round" }])
  }))
})))
