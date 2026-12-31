import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { SqlClient } from "effect/sql"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { migrations } from "../../src/runtime/store.ts"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { migrate } from "@easter-review-desk/storage/storage"
import { transientTestStore } from "./test-store.ts"
import { releaseInputs, restoreRelease, verifyRelease } from "./upgrade-fixture.ts"

it.effect("matches the three original theme states and the submission media reference", () =>
  Effect.asVoid(releaseInputs))

const compare = (folder: string) => Effect.gen(function* () {
  const records = yield* restoreRelease(folder)
  yield* migrate(migrations)
  const sql = yield* SqlClient.SqlClient
  const preferences = sql`SELECT theme, mode, language FROM "user" ORDER BY email`
  const original = records.rows.user.map(({ theme, mode, language }) => ({ theme, mode, language }))
  expect(yield* preferences).toStrictEqual(original)
  const review = yield* verifyRelease(folder)
  expect(yield* preferences).toStrictEqual(original.map(row =>
    row.theme === "klasszikus" ? { ...row, mode: "light" } : row))
  yield* sql`
    INSERT INTO review_comment (review_id, n, author, text, at)
    VALUES (${review}, 1, 'user', 'Check the title.', '2026-12-23T12:02:00.000Z')`
  expect(yield* sql`
    SELECT decision::json ->> 'id' AS decision, comments::json -> 0 ->> 'text' AS comment
    FROM follow_decision JOIN follow_comments ON review_id = decision::json ->> 'reviewId'`
  ).toEqual([{ decision: "D-0001", comment: "Check the title." }])
})

it.live("replays the v0.61.0 PostgreSQL records, HTTP results and original file bytes twice", () =>
  Effect.gen(function* () {
    for (let run = 0; run < 2; run++) {
      const folder = yield* tempFolder
      yield* compare(folder).pipe(Effect.provide(Layer.mergeAll(
        transientTestStore(folder), MediaFinalizer.layer, ImageService.layer, Layer.succeed(IntakeFolder, folder),
      ).pipe(Layer.provideMerge(BunFileSystem.layer))), Effect.scoped)
    }
  }))
