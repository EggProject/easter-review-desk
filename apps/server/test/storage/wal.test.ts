import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { withStore } from "./fixtures.ts"

it.effect("opens an on-disk database in WAL mode", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  yield* withStore(folder, Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const rows = yield* sql<{ journal_mode: string }>`PRAGMA journal_mode`
    expect(rows).toEqual([{ journal_mode: "wal" }])
  }))
})))
