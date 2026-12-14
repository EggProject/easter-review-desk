import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect, Result, Schema } from "effect"
import {
  BatchResultRequest,
  CommentRequest,
  DeleteMarkRequest,
  EditMarkRequest,
  MarkParams,
  ReviewParams,
  SaveMarkRequest,
  UploadMeta,
} from "../../../src/http/reviews/requests.ts"
import {
  CommentResponse,
  DecisionResponse,
  FrameResponse,
  MarkerResponse,
  SnapshotResponse,
  UploadResponse,
} from "../../../src/http/reviews/responses.ts"
import { ReviewsGroup } from "../../../src/http/reviews/group.ts"

const recorded: unknown = JSON.parse(readFileSync(new URL("./samples.json", import.meta.url), "utf8"))
const Samples = Schema.Struct({
  snapshotRequest: Schema.Unknown,
  snapshot: Schema.Unknown,
  upload: Schema.Unknown,
  round: Schema.Unknown,
  decisions: Schema.Array(Schema.Unknown),
  uploadResult: Schema.Unknown,
  roundResult: Schema.Unknown,
  comment: Schema.Unknown,
  saveMark: Schema.Unknown,
  editMark: Schema.Unknown,
  deleteMark: Schema.Unknown,
  deletedMark: Schema.Unknown,
  batchResults: Schema.Array(Schema.Struct({ request: Schema.Unknown, response: Schema.Unknown })),
})
const samples = Schema.decodeUnknownSync(Samples)(recorded)

const roundTrip = <A>(decode: (input: unknown) => A, encode: (value: A) => unknown, sample: unknown): void => {
  expect(encode(decode(sample))).toStrictEqual(sample)
}

const failure = (result: Result.Result<unknown, Schema.SchemaError>): string => {
  if (Result.isSuccess(result)) throw new Error("Expected decoding failure")
  return result.failure.message
}

it.effect("round trips the snapshot request and response, the upload metadata and the new round metadata", () => Effect.sync(() => {
  roundTrip(Schema.decodeUnknownSync(ReviewParams), Schema.encodeSync(ReviewParams), samples.snapshotRequest)
  roundTrip(Schema.decodeUnknownSync(SnapshotResponse), Schema.encodeSync(SnapshotResponse), samples.snapshot)
  roundTrip(Schema.decodeUnknownSync(UploadMeta), Schema.encodeSync(UploadMeta), samples.upload)
  roundTrip(Schema.decodeUnknownSync(UploadMeta), Schema.encodeSync(UploadMeta), samples.round)
}))

it.effect("declares the upload as a multipart request", () => Effect.sync(() => {
  const payload = ReviewsGroup.endpoints.upload.payload
  expect([...payload.keys()]).toStrictEqual(["multipart/form-data"])
  expect([...payload.values()][0]?.encoding._tag).toBe("Multipart")
}))

it.effect("round trips the upload answers with the item id, the round, the warning and the earlier decision", () => Effect.sync(() => {
  roundTrip(Schema.decodeUnknownSync(UploadResponse), Schema.encodeSync(UploadResponse), samples.uploadResult)
  roundTrip(Schema.decodeUnknownSync(UploadResponse), Schema.encodeSync(UploadResponse), samples.roundResult)
  const answer = Schema.decodeUnknownSync(UploadResponse)(samples.roundResult)
  expect(answer.reviewId).toBe("R-1")
  expect(answer.round).toBe(2)
  expect(answer.warnings).toStrictEqual(["320-nak jelölve, 400 képpontnak mérve"])
  expect(answer.earlierDecisions[0]?.outcome).toBe("accepted-with-changes")
}))

it.effect("round trips the three decision outcomes", () => Effect.sync(() => {
  for (const decision of samples.decisions) {
    roundTrip(Schema.decodeUnknownSync(DecisionResponse), Schema.encodeSync(DecisionResponse), decision)
  }
  expect(samples.decisions.map((decision) => Schema.decodeUnknownSync(DecisionResponse)(decision).outcome)).toStrictEqual([
    "accepted",
    "accepted-with-changes",
    "rejected",
  ])
}))

it.effect("round trips the comment request and response", () => Effect.sync(() => {
  roundTrip(Schema.decodeUnknownSync(CommentResponse), Schema.encodeSync(CommentResponse), samples.comment)
  roundTrip(Schema.decodeUnknownSync(CommentRequest), Schema.encodeSync(CommentRequest), { author: "user", text: "Why did the button move up?" })
}))

it.effect("round trips saving, editing and deleting a mark", () => Effect.sync(() => {
  roundTrip(Schema.decodeUnknownSync(SaveMarkRequest), Schema.encodeSync(SaveMarkRequest), samples.saveMark)
  roundTrip(Schema.decodeUnknownSync(EditMarkRequest), Schema.encodeSync(EditMarkRequest), samples.editMark)
  roundTrip(Schema.decodeUnknownSync(DeleteMarkRequest), Schema.encodeSync(DeleteMarkRequest), samples.deleteMark)
  roundTrip(Schema.decodeUnknownSync(MarkerResponse), Schema.encodeSync(MarkerResponse), samples.deletedMark)
}))

it.effect("round trips the ok and change batch results", () => Effect.sync(() => {
  for (const result of samples.batchResults) {
    roundTrip(Schema.decodeUnknownSync(BatchResultRequest), Schema.encodeSync(BatchResultRequest), result.request)
    roundTrip(Schema.decodeUnknownSync(FrameResponse), Schema.encodeSync(FrameResponse), result.response)
  }
  expect(samples.batchResults.map((result) => Schema.decodeUnknownSync(FrameResponse)(result.response).verdict)).toStrictEqual([
    "ok",
    "change",
  ])
}))

it.effect("rejects invalid identifiers at the named field", () => Effect.sync(() => {
  expect(failure(Schema.decodeUnknownResult(ReviewParams)({ reviewId: "" }))).toContain('["reviewId"]')
  expect(failure(Schema.decodeUnknownResult(MarkParams)({ reviewId: "R-1", markerId: "" }))).toContain('["markerId"]')
}))

it.effect("rejects a wrong field type at the named field", () => Effect.sync(() => {
  const mark = Schema.decodeUnknownSync(SaveMarkRequest)(samples.saveMark)
  expect(failure(Schema.decodeUnknownResult(SaveMarkRequest)({ ...mark, width: "390" }))).toContain('["width"]')
}))

it.effect("rejects a mark target that does not fit the item kind", () => Effect.sync(() => {
  const passage = { side: "before", start: 2, end: 8, quote: "exact!" }
  const mark = Schema.decodeUnknownSync(SaveMarkRequest)(samples.saveMark)
  expect(failure(Schema.decodeUnknownResult(SaveMarkRequest)({ ...mark, passage }))).toContain('["passage"]')
  expect(failure(Schema.decodeUnknownResult(SaveMarkRequest)({ ...mark, kind: "text" }))).toContain('["sideId"]')
  const upload = Schema.decodeUnknownSync(UploadMeta)(samples.upload)
  expect(failure(Schema.decodeUnknownResult(UploadMeta)({ ...upload, markers: [{ ...mark, passage }] }))).toContain('["markers"][0]["passage"]')
}))
