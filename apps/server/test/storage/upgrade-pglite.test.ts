import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { migrations } from "../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { releaseRecords, restoreRecords } from "./release-records.ts"
import { transientTestStore } from "./test-store.ts"
import { releaseInputs } from "./upgrade-fixture.ts"

it.effect("runs only the pending migration on v0.61.0 and keeps its PostgreSQL schema, history and rows", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const { records } = yield* releaseInputs
    yield* Effect.gen(function* () {
      yield* restoreRecords(records)
      expect(yield* migrate(migrations)).toEqual([[12, "whole-element-marks"]])
      const { schema, history, rows } = yield* releaseRecords
      assertGoldenJson(schema, records.schema)
      assertGoldenJson(history.slice(0, -1), records.history)
      expect(history.at(-1)).toMatchObject({ migration_id: 12, name: "whole-element-marks" })
      assertGoldenJson(JSON.parse(JSON.stringify(rows)), records.rows)
      expect(yield* migrate(migrations)).toEqual([])
      expect(yield* releaseRecords).toStrictEqual({ schema, history, rows })
    }).pipe(Effect.provide(transientTestStore(folder)), Effect.provide(BunFileSystem.layer))
  }))
