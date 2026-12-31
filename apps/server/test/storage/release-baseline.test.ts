import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Clock, Effect, FileSystem, Layer, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { storage } from "../../src/config.ts"
import { ImageService } from "../../src/media/images/service.ts"
import { IntakeFolder } from "../../src/reviews/intake/save.ts"
import { migrations } from "../../src/runtime/migrations.ts"
import { MediaFinalizer } from "../../src/storage/media.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { Records, releasePermissions, releaseRecords, restoreRecords } from "./release-records.ts"
import { openReleaseServer, releaseResponses } from "./release-responses.ts"
import { pgliteTestStore, testDialect } from "./test-store.ts"

const directory = new URL("../../../../packages/test-kit/fixtures/upgrade-v0-61-0/", import.meta.url)
const fixture = (name: string) => Effect.promise(() => readFile(new URL(name, directory), "utf8"))
const identifier = Schema.String.check(Schema.isUUID(4))
const Media = Schema.Struct({
  submission: identifier, name: Schema.Literal("1.png"),
  src: Schema.NonEmptyString, base64: Schema.String.check(Schema.isBase64()),
})

const inputs = Effect.gen(function* () {
  const records = Schema.decodeUnknownSync(Schema.fromJsonString(Records))(yield* fixture("records.json"))
  const media = Schema.decodeUnknownSync(Schema.fromJsonString(Media))(yield* fixture("media.json"))
  const expected: unknown = JSON.parse(yield* fixture("responses.json"))
  const review = Schema.decodeUnknownSync(identifier)(records.rows.review_identity[0].id)
  expect(records.rows.user.map(({ theme }) => theme)).toStrictEqual(["klasszikus", "eggproject", null])
  expect(records.rows.submission[0].id).toBe(media.submission)
  expect(media.src).toBe(`/api/media/${encodeURIComponent(`${media.submission}/${media.name}`)}`)
  return { records, media, expected, review }
})

it.effect("matches the three original theme states and the submission media reference", () =>
  Effect.asVoid(inputs))

const compare = (folder: string) => Effect.gen(function* () {
  const { records, media, expected, review } = yield* inputs
  const filesystem = yield* FileSystem.FileSystem
  const destination = join(folder, storage.media, media.submission)
  yield* filesystem.makeDirectory(destination)
  yield* filesystem.writeFile(join(destination, media.name), Buffer.from(media.base64, "base64"))
  yield* restoreRecords(records)
  const actual = yield* releaseRecords
  expect(actual.rows.apikey.map(({ name }) => name), "keys before migration").toEqual(["classic", "current", "unset"])
  // Compare the unmodified release before starting any current application or identity migrations.
  assertGoldenJson(JSON.parse(JSON.stringify(actual)), {
    schema: records.schema, history: records.history, rows: records.rows,
  })
  yield* migrate(migrations)
  const clock = yield* TestClock.make()
  yield* clock.setTime(Date.UTC(2026, 11, 23, 12))
  const server = yield* openReleaseServer(folder).pipe(Effect.provideService(Clock.Clock, clock))
  assertGoldenJson(yield* releasePermissions, records.permissions)
  const results = yield* releaseResponses(server, review, media.submission, media.src)
  for (const name of ["anonymousReview", "anonymousMedia", "anonymousAssignment", "keyReview"]) {
    expect(results.responses[name]?.status, name).toBe(401)
  }
  assertGoldenJson(results, expected)
  expect(results.responses.screenshot?.body).toBe(media.base64)
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    INSERT INTO review_comment (review_id, n, author, text, at)
    VALUES (${review}, 1, 'user', 'Check the title.', '2026-12-23T12:02:00.000Z')`
  expect(yield* sql`
    SELECT decision::json ->> 'id' AS decision, comments::json -> 0 ->> 'text' AS comment
    FROM follow_decision JOIN follow_comments ON review_id = decision::json ->> 'reviewId'`
  ).toEqual([{ decision: "D-0001", comment: "Check the title." }])
})

if (testDialect === "pg") {
  it.live("replays the v0.61.0 PostgreSQL records, HTTP results and original file bytes twice", () =>
    Effect.gen(function* () {
      for (let run = 0; run < 2; run++) {
        const folder = yield* tempFolder
        yield* compare(folder).pipe(Effect.provide(Layer.mergeAll(
          pgliteTestStore(folder), MediaFinalizer.layer, ImageService.layer, Layer.succeed(IntakeFolder, folder),
        ).pipe(Layer.provideMerge(BunFileSystem.layer))), Effect.scoped)
      }
    }))
}
