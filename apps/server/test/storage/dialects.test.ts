import type { SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { readFile } from "node:fs/promises"
import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, type FileSystem, Layer, Schema } from "effect"
import type { StorageSettings } from "@easter-review-desk/storage/settings"
import type { SqlClient } from "effect/sql"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { migrations } from "../../src/runtime/store.ts"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { migrate, type StoreMigrator } from "@easter-review-desk/storage/storage"
import { openQueryHttp, type QueryRequest } from "../queries/http.ts"
import { decodeDecision, patchFrame, send } from "../reviews/batch/requests.ts"
import { batchUpload, ownMark } from "../reviews/batch/samples.ts"
import { member, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, decide, form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { changeMark } from "../reviews/marks/requests.ts"
import { asAgent, image, imageBytes, imageSide, region } from "../reviews/marks/samples.ts"
import { testStore, transientTestStore } from "./test-store.ts"

// The same requests on persisted and transient PostgreSQL clusters must give byte-identical API responses.
const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g

// Random review IDs differ between the two runs, so each one is numbered in the order it first appears.
const normalize = (bodies: Readonly<Record<string, string>>) => {
  const seen = new Map<string, string>()
  const text = JSON.stringify(bodies)
  return text.replace(uuid, (id) => {
    const known = seen.get(id) ?? `uuid-${String(seen.size + 1)}`
    seen.set(id, known)
    return known
  })
}

// The golden file keeps each normalized response body as readable JSON.
const decodeBodies = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.fromJsonString(Schema.Unknown))),
)

const body = Effect.fnUntraced(function* (request: QueryRequest, path: string) {
  const response = yield* request(path)
  const text = yield* Effect.promise(() => response.text())
  expect(response.status, `${path}: ${text}`).toBe(200)
  return text
})

const at = (minute: number) => Date.UTC(2026, 1, 1, 10, minute)

const scenario = (folder: string) => Effect.gen(function* () {
  const { request } = yield* openQueryHttp

  const option = { id: "keep", label: "Keep it", description: "Use the submitted text.", recommended: true }
  const text = yield* upload(request, form({ ...textItem, options: [option] }), "text with an option")
  yield* request(`/api/reviews/${text.reviewId}`, undefined, at(1))
  const chosen = yield* decodeDecision(yield* send(request, "POST", `${text.reviewId}/decisions`, {
    outcome: "accepted", optionId: option.id, note: "Keep the copy.",
  }))

  const after = { ...image, path: "after.png" }
  const bytes = yield* imageBytes
  const archive = yield* zipFile(folder, [member(image.path, bytes), member(after.path, bytes)])
  const mark = {
    ...region, kind: "before-after", author: "user", sideId: "a", width: 390, note: "Keep the spacing.",
  } satisfies SaveMarkRequest
  const sides = [imageSide, { id: "b", label: "After", images: [after] }]
  const meta = { ...base, kind: mark.kind, sides, markers: [asAgent(mark, 3)] }
  const pictured = yield* upload(request, form(meta, ["images.zip", archive]), "first image round")
  const path = `${pictured.reviewId}/markers`
  yield* request(`/api/reviews/${pictured.reviewId}`, undefined, at(2))
  const first = yield* changeMark(request, "POST", path, mark)
  const second = yield* changeMark(request, "POST", path, { ...mark, note: "Remove this mark." })
  yield* changeMark(request, "PATCH", `${path}/${first.id}`, { ...mark, note: "Keep the original spacing." })
  yield* changeMark(request, "DELETE", `${path}/${second.id}`)
  const marked = yield* decide(request, pictured.reviewId, "Keep the spacing in the next round.")
  yield* request(`/api/reviews/${pictured.reviewId}`, undefined, at(3))
  yield* upload(request, form({ ...meta, reviewId: pictured.reviewId, question: "Is the spacing kept?" },
    ["images.zip", archive]), "second image round")
  yield* changeMark(request, "POST", path, { ...mark, note: "A mark in the second round." })

  const batch = yield* upload(request, yield* batchUpload(folder, 3), "three batch frames")
  yield* request(`/api/reviews/${batch.reviewId}`, undefined, at(4))
  yield* changeMark(request, "POST", `${batch.reviewId}/markers`, ownMark)
  yield* patchFrame(request, batch.reviewId, "frame-01", { verdict: "change", note: "Move the field." })
  yield* patchFrame(request, batch.reviewId, "frame-02", { verdict: "ok" })
  yield* patchFrame(request, batch.reviewId, "frame-03", { verdict: "ok" })
  const finished = yield* decodeDecision(yield* send(request, "POST", `${batch.reviewId}/frames/finish`))

  return normalize({
    decisionDetail: yield* body(request, `/api/decisions/${chosen.id}`),
    markRounds: yield* body(request, `/api/reviews/${pictured.reviewId}`),
    markDecision: yield* body(request, `/api/decisions/${marked.id}`),
    batchReview: yield* body(request, `/api/reviews/${batch.reviewId}`),
    batchResult: yield* body(request, `/api/decisions/${finished.id}`),
  })
})

const run = <E>(store: (folder: string) => Layer.Layer<SqlClient.SqlClient | StoreMigrator | StorageSettings, E, FileSystem.FileSystem>) => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  return yield* migrate(migrations).pipe(Effect.andThen(scenario(folder)), Effect.provide(Layer.mergeAll(
    store(folder), MediaFinalizer.layer, ImageService.layer, Layer.succeed(IntakeFolder, folder),
  ).pipe(Layer.provideMerge(BunFileSystem.layer))))
}))

it.effect("returns byte-identical decision details, mark rounds and batch results on persisted and transient PostgreSQL clusters", () =>
  Effect.gen(function* () {
    const persisted = yield* run(testStore)
    const transient = yield* run(transientTestStore)
    expect(transient).toBe(persisted)
    const golden = yield* Effect.promise(() => readFile(new URL("./goldens/dialects.json", import.meta.url), "utf8"))
    const expected: unknown = JSON.parse(golden)
    assertGoldenJson(decodeBodies(persisted), expected)
  }))
