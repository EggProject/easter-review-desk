import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { member, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { form, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { expect } from "@effect/vitest"
import { Clock, Effect, FileSystem, Schema } from "effect"
import { TestClock } from "effect/testing"
import { storage } from "../../src/settings.ts"
import { openQueryHttp } from "../queries/http.ts"
import { Records, releasePermissions, releaseRecords, restoreRecords } from "./release-records.ts"
import { openReleaseServer, releaseResponses } from "./release-responses.ts"
import { changedResponses, markedPage, markedText } from "./upgraded-reference.ts"

const directory = new URL("../../../../packages/test-kit/fixtures/upgrade-v0-61-0/", import.meta.url)
const fixture = (name: string) => Effect.promise(() => readFile(new URL(name, directory), "utf8"))
const identifier = Schema.String.check(Schema.isUUID(4))
const Media = Schema.Struct({
  submission: identifier, name: Schema.Literal("1.png"),
  src: Schema.NonEmptyString, base64: Schema.String.check(Schema.isBase64()),
})
const ReleaseHttp = Schema.Struct({
  requests: Schema.Json,
  responses: Schema.Record(Schema.String, Schema.Struct({
    status: Schema.Int, contentType: Schema.NullOr(Schema.String), body: Schema.String,
  })),
})

export const releaseInputs = Effect.gen(function* () {
  const records = Schema.decodeUnknownSync(Schema.fromJsonString(Records))(yield* fixture("records.json"))
  const media = Schema.decodeUnknownSync(Schema.fromJsonString(Media))(yield* fixture("media.json"))
  const expected = Schema.decodeUnknownSync(Schema.fromJsonString(ReleaseHttp), { onExcessProperty: "error" })(
    yield* fixture("responses.json"))
  const review = Schema.decodeUnknownSync(identifier)(records.rows.review_identity[0].id)
  expect(records.rows.user.map(({ theme }) => theme)).toStrictEqual(["klasszikus", "eggproject", null])
  expect(records.rows.submission[0].id).toBe(media.submission)
  expect(media.src).toBe(`/api/media/${encodeURIComponent(`${media.submission}/${media.name}`)}`)
  return { records, media, expected, review }
})

export const restoreRelease = (folder: string) => Effect.gen(function* () {
  const { records, media } = yield* releaseInputs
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
  return records
})

export const uploadMarkedRounds = (folder: string) => Effect.gen(function* () {
  const { request } = yield* openQueryHttp
  const archive = yield* zipFile(folder, [member("old/main.html", Buffer.from('<button id="action">Continue</button>'))])
  const page = yield* upload(request, form(markedPage, ["pages.zip", archive]), "HTML marks")
  const text = yield* upload(request, form(markedText), "passage")
  return { page: page.reviewId, text: text.reviewId }
}).pipe(Effect.provideService(IntakeFolder, folder), Effect.provide(ImageService.layer), Effect.scoped)

export const verifyRelease = (folder: string) => Effect.gen(function* () {
  const { records, media, expected, review } = yield* releaseInputs
  const filesystem = yield* FileSystem.FileSystem
  const file = yield* filesystem.readFile(join(folder, storage.media, media.submission, media.name))
  expect(Buffer.from(file).toString("base64")).toBe(media.base64)
  const clock = yield* TestClock.make()
  yield* clock.setTime(Date.UTC(2026, 11, 23, 12))
  const server = yield* openReleaseServer(folder).pipe(Effect.provideService(Clock.Clock, clock))
  assertGoldenJson(yield* releasePermissions, records.permissions)
  const results = yield* releaseResponses(server, review, media.submission, media.src)
  for (const name of ["anonymousReview", "anonymousMedia", "anonymousAssignment", "keyReview"]) {
    expect(results.responses[name]?.status, name).toBe(401)
  }
  const responses = { ...expected.responses }
  for (const [name, preferences] of Object.entries(changedResponses)) {
    const recorded = expected.responses[name]
    if (!recorded) throw new Error("Missing v0.61.0 response: " + name)
    expect(recorded.body, name).toBe(JSON.stringify({ theme: "klasszikus", mode: preferences.mode, language: "en" }))
    responses[name] = { ...recorded, body: JSON.stringify(preferences) }
  }
  assertGoldenJson(results, { ...expected, responses })
  expect(results.responses.screenshot?.body).toBe(media.base64)
  return review
})
