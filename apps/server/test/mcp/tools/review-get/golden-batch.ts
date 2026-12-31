import { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { patchFrame } from "../../../reviews/batch/requests.ts"
import { batchUpload, firstNote, frames, ownMark, secondNote } from "../../../reviews/batch/samples.ts"
import { upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { saveMark } from "./seed.ts"
import type { RequestFixture } from "./server.ts"

export const prepareBatch = Effect.fnUntraced(function* (request: RequestFixture, folder: string, reviewId: string) {
  const body = yield* batchUpload(folder)
  const meta = Schema.decodeUnknownSync(Schema.fromJsonString(UploadMeta))(body.get("meta"))
  body.set("meta", JSON.stringify({ ...meta, reviewId }))
  expect(yield* upload(request, body, reviewId)).toMatchObject({ reviewId, round: 1 })
  expect(yield* saveMark(request, reviewId, ownMark)).toMatchObject({ n: 2, frameId: "frame-01" })
  yield* patchFrame(request, reviewId, "frame-01", { verdict: "change", note: firstNote })
  yield* patchFrame(request, reviewId, "frame-02", { verdict: "change", note: secondNote })
  for (const { id } of frames.slice(2)) yield* patchFrame(request, reviewId, id, { verdict: "ok" })
})
