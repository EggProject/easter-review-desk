import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { assertGoldenJson } from "@easter-review-desk/test-kit/effect/golden-json"
import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Clock, Effect, FileSystem, Layer, Schema } from "effect"
import { TestClock } from "effect/testing"
import { storage } from "../../src/config.ts"
import { ImageService } from "../../src/media/images/service.ts"
import { IntakeFolder } from "../../src/reviews/intake/save.ts"
import { migrations } from "../../src/runtime/migrations.ts"
import { MediaFinalizer } from "../../src/storage/media.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { openPreferencesServer } from "../auth/preferences/server.ts"
import { Records, releaseRecords, restoreRecords } from "./release-records.ts"
import { releaseResponses } from "./release-responses.ts"
import { pgliteTestStore } from "./test-store.ts"

const directory = new URL("../../../../packages/test-kit/fixtures/upgrade-v0-61-0/", import.meta.url)
const fixture = (name: string) => Effect.promise(() => readFile(new URL(name, directory), "utf8"))
const identifier = Schema.String.check(Schema.isUUID(4))
const Media = Schema.Struct({
  submission: identifier, name: Schema.Literal("1.png"),
  src: Schema.NonEmptyString, base64: Schema.String.check(Schema.isBase64()),
})

// Exercise the release boundary only. No live upgrade reads these records.
const compare = (folder: string) => Effect.gen(function* () {
  const records = Schema.decodeUnknownSync(Schema.fromJsonString(Records))(yield* fixture("records.json"))
  const media = Schema.decodeUnknownSync(Schema.fromJsonString(Media))(yield* fixture("media.json"))
  const expected: unknown = JSON.parse(yield* fixture("responses.json"))
  const review = Schema.decodeUnknownSync(identifier)(records.rows.review_identity[0].id)
  expect(records.rows.user.map(({ theme }) => theme)).toStrictEqual(["klasszikus", "eggproject", null])
  expect(records.rows.submission[0].id).toBe(media.submission)
  expect(media.src).toBe(`/api/media/${encodeURIComponent(`${media.submission}/${media.name}`)}`)
  const filesystem = yield* FileSystem.FileSystem
  const destination = join(folder, storage.media, media.submission)
  yield* filesystem.makeDirectory(destination)
  yield* filesystem.writeFile(join(destination, media.name), Buffer.from(media.base64, "base64"))
  yield* migrate(migrations.slice(0, 11))
  const clock = yield* TestClock.make()
  yield* clock.setTime(Date.UTC(2026, 11, 23, 12))
  const server = yield* openPreferencesServer(folder).pipe(Effect.provideService(Clock.Clock, clock))
  const password = randomUUID()
  const keys = yield* restoreRecords(server.auth, password, records)
  const actual = yield* releaseRecords
  // The driver returns JavaScript dates. Encode them as the ISO timestamps in the release JSON.
  assertGoldenJson(JSON.parse(JSON.stringify(actual)), {
    schema: records.schema, history: records.history, permissions: records.permissions, rows: records.rows,
  })
  const results = yield* releaseResponses(server, folder, password, keys, review, media.submission, media.src)
  assertGoldenJson(results, expected)
  expect(results.responses.screenshot?.body).toBe(media.base64)
})

it.live("replays the v0.61.0 PostgreSQL records, HTTP results and original file bytes twice", () =>
  Effect.gen(function* () {
    for (let run = 0; run < 2; run++) {
      const folder = yield* tempFolder
      yield* compare(folder).pipe(Effect.provide(Layer.mergeAll(
        pgliteTestStore(folder), MediaFinalizer.layer, ImageService.layer, Layer.succeed(IntakeFolder, folder),
      ).pipe(Layer.provideMerge(BunFileSystem.layer))), Effect.scoped)
    }
  }))
