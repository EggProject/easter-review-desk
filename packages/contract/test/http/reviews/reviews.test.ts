import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Layer, Result, Schema, Sink } from "effect"
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse, HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiClient, HttpApiError, HttpApiTest } from "effect/http-api"
import {
  AnnotationRequest,
  BatchResultRequest,
  CommentRequest,
  DecisionRequest,
  EditMarkRequest,
  MarkParams,
  ReviewParams,
  SaveMarkRequest,
  UploadMeta,
  UploadRequest,
  WithdrawRequest,
} from "@easter-review-desk/http-contract/reviews/requests"
import {
  AnnotationResponse,
  CommentResponse,
  DecisionResponse,
  FrameResponse,
  MarkerResponse,
  SnapshotResponse,
  Refused,
  UploadRefused,
  UploadResponse,
  WithdrawResponse,
} from "@easter-review-desk/http-contract/reviews/responses"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"

const recorded: unknown = JSON.parse(readFileSync(new URL("./samples.json", import.meta.url), "utf8"))
const Samples = Schema.Struct({
  withdrawRequest: Schema.Unknown,
  withdrawResponse: Schema.Unknown,
  snapshotRequest: Schema.Unknown,
  snapshot: Schema.Unknown,
  upload: Schema.Unknown,
  round: Schema.Unknown,
  variantsUpload: Schema.Unknown,
  videoUpload: Schema.Unknown,
  rawVideoUpload: Schema.Unknown,
  namedRawVideoUpload: Schema.Unknown,
  decisions: Schema.Array(Schema.Unknown),
  decisionRequests: Schema.Array(Schema.Unknown),
  uploadResult: Schema.Unknown,
  roundResult: Schema.Unknown,
  comment: Schema.Unknown,
  saveMark: Schema.Unknown,
  editMark: Schema.Unknown,
  savedMark: Schema.Unknown,
  editedMark: Schema.Unknown,
  deleteMark: Schema.Unknown,
  deletedMark: Schema.Unknown,
  batchResults: Schema.Array(Schema.Struct({ request: Schema.Unknown, response: Schema.Unknown })),
  media: Schema.Struct({ whole: Schema.Array(Schema.Number) }),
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

it.effect("round trips the current screenshot and recording paths and rejects wrong field types", () => Effect.sync(() => {
  for (const sample of [samples.variantsUpload, samples.videoUpload, samples.rawVideoUpload, samples.namedRawVideoUpload]) {
    roundTrip(Schema.decodeUnknownSync(UploadMeta), Schema.encodeSync(UploadMeta), sample)
  }
  const variants = Schema.decodeUnknownSync(UploadMeta)(samples.variantsUpload)
  const video = Schema.decodeUnknownSync(UploadMeta)(samples.videoUpload)
  expect(failure(Schema.decodeUnknownResult(UploadMeta)({ ...variants, current: "card.png" }))).toContain('["current"]')
  for (const src of [null, 390, false, [], {}, "", " \t"]) {
    expect(failure(Schema.decodeUnknownResult(UploadMeta)({ ...video, src }))).toContain('["src"]')
  }
}))

it.effect("round trips the upload answers with the item id, the round, the warning and the earlier decision", () => Effect.sync(() => {
  roundTrip(Schema.decodeUnknownSync(UploadResponse), Schema.encodeSync(UploadResponse), samples.uploadResult)
  roundTrip(Schema.decodeUnknownSync(UploadResponse), Schema.encodeSync(UploadResponse), samples.roundResult)
  const answer = Schema.decodeUnknownSync(UploadResponse)(samples.roundResult)
  expect(answer.reviewId).toBe("R-1")
  expect(answer.round).toBe(2)
  expect(answer.summary).toBe("The button moved back above the title.")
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

it.effect("round trips withdrawal and rejects an empty reason", () => Effect.sync(() => {
  roundTrip(Schema.decodeUnknownSync(WithdrawRequest), Schema.encodeSync(WithdrawRequest), samples.withdrawRequest)
  roundTrip(Schema.decodeUnknownSync(WithdrawResponse), Schema.encodeSync(WithdrawResponse), samples.withdrawResponse)
  expect(failure(Schema.decodeUnknownResult(WithdrawRequest)({ reason: "" }))).toContain('["reason"]')
}))

it.effect("rejects an unknown refusal reason", () => Effect.sync(() => {
  expect(failure(Schema.decodeUnknownResult(Refused)({ _tag: "Refused", reason: "unknown" }))).toContain('["reason"]')
}))

it.effect("round trips all three upload refusal reasons with their message", () => Effect.sync(() => {
  for (const reason of ["zip", "archive", "missing"] as const) {
    const sample = { _tag: "UploadRefused", reason, message: "Named cause" }
    roundTrip(Schema.decodeUnknownSync(UploadRefused), Schema.encodeSync(UploadRefused), sample)
  }
  expect(failure(Schema.decodeUnknownResult(UploadRefused)({
    _tag: "UploadRefused", reason: "unknown", message: "Named cause",
  }))).toContain('["reason"]')
}))

it.effect("round trips saving, editing and deleting a mark", () => Effect.sync(() => {
  roundTrip(Schema.decodeUnknownSync(SaveMarkRequest), Schema.encodeSync(SaveMarkRequest), samples.saveMark)
  roundTrip(Schema.decodeUnknownSync(EditMarkRequest), Schema.encodeSync(EditMarkRequest), samples.editMark)
  roundTrip(Schema.decodeUnknownSync(MarkParams), Schema.encodeSync(MarkParams), samples.deleteMark)
  roundTrip(Schema.decodeUnknownSync(MarkerResponse), Schema.encodeSync(MarkerResponse), samples.deletedMark)
}))

it.effect("accepts text upload metadata without a file", () => Effect.sync(() => {
  const upload = Schema.decodeUnknownSync(UploadMeta)(samples.upload)
  const meta = { ...upload, kind: "text", markers: [], before: { label: "Before", text: "Old" }, after: { label: "After", text: "New" } }
  expect(Schema.decodeUnknownSync(UploadRequest)({ meta: JSON.stringify(meta) }).meta).toStrictEqual(meta)
}))

it.effect("rejects video and picture uploads without a file", () => Effect.sync(() => {
  expect(failure(Schema.decodeUnknownResult(UploadRequest)({ meta: JSON.stringify(samples.rawVideoUpload) }))).toContain('["file"]')
  expect(failure(Schema.decodeUnknownResult(UploadRequest)({ meta: JSON.stringify(samples.upload) }))).toContain('["file"]')
}))

it.effect("requires unique positive integer marker numbers on multipart uploads and stored metadata", () => Effect.sync(() => {
  const upload = Schema.decodeUnknownSync(UploadMeta)(samples.upload)
  const meta = { ...upload, kind: "text" }
  const marker = {
    author: "agent", note: "Check this word.", passage: { side: "before", start: 0, end: 4, quote: "This" },
    x: 0, y: 0, w: 0, h: 0,
  }
  const withNumbers = (numbers: readonly unknown[]) => ({ ...meta, markers: numbers.map((n) => ({ ...marker, n })) })
  for (const decode of [
    (numbers: readonly unknown[]) => Schema.decodeUnknownResult(UploadRequest)({ meta: JSON.stringify(withNumbers(numbers)) }),
    (numbers: readonly unknown[]) => Schema.decodeUnknownResult(UploadMeta)(withNumbers(numbers)),
  ]) {
    expect(Result.isSuccess<unknown, Schema.SchemaError>(decode([1, Number.MAX_SAFE_INTEGER - 1]))).toBe(true)
    for (const n of [undefined, 0, -1, 1.5, "7", Number.MAX_SAFE_INTEGER]) {
      expect(failure(decode([n]))).toContain('["markers"][0]["n"]')
    }
    expect(failure(decode([7, 7]))).toContain('["markers"][1]["n"]')
  }
}))

it.effect("rejects upload metadata without a session", () => Effect.sync(() => {
  const upload = Schema.decodeUnknownSync(UploadMeta)(samples.upload)
  expect(failure(Schema.decodeUnknownResult(UploadMeta)({ ...upload, sessionId: undefined }))).toContain('["sessionId"]')
}))

it.effect("accepts an HTML upload mark without a picture but requires one when saving", () => Effect.sync(() => {
  const upload = Schema.decodeUnknownSync(UploadMeta)(samples.upload)
  const mark = Schema.decodeUnknownSync(SaveMarkRequest)(samples.saveMark)
  const htmlMark = { ...mark, anchor: { selector: "#button", text: "Button" } }
  expect(Schema.decodeUnknownSync(UploadMeta)({ ...upload, kind: "html", markers: [{ ...htmlMark, n: 7 }] }).markers?.[0]?.anchor)
    .toStrictEqual(htmlMark.anchor)
  expect(failure(Schema.decodeUnknownResult(SaveMarkRequest)({ ...htmlMark, kind: "html" }))).toContain('["picture"]')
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
  const upload = Schema.decodeUnknownSync(UploadMeta)(samples.upload)
  expect(failure(Schema.decodeUnknownResult(UploadMeta)({ ...upload, question: ["Wrong"] }))).toContain('["question"]')
}))

it.effect("rejects a mark target that does not fit the item kind", () => Effect.sync(() => {
  const passage = { side: "before", start: 2, end: 8, quote: "exact!" }
  const mark = Schema.decodeUnknownSync(SaveMarkRequest)(samples.saveMark)
  expect(failure(Schema.decodeUnknownResult(SaveMarkRequest)({ ...mark, passage }))).toContain('["passage"]')
  expect(failure(Schema.decodeUnknownResult(SaveMarkRequest)({ ...mark, kind: "text" }))).toContain('["sideId"]')
  const upload = Schema.decodeUnknownSync(UploadMeta)(samples.upload)
  expect(failure(Schema.decodeUnknownResult(UploadMeta)({ ...upload, markers: [{ ...mark, n: 7, passage }] })))
    .toContain('["markers"][0]["passage"]')
}))

it.effect("validates the observed round, submitted numbers and complete optional regions", () => Effect.sync(() => {
  const mark = { kind: "variants", optionId: "first", anchor: { selector: "#title", text: "Title" }, n: 4, note: " Read. " }
  const request = { round: 1, marks: [mark] }
  expect(Schema.decodeUnknownSync(AnnotationRequest)(request)).toStrictEqual(request)
  expect(failure(Schema.decodeUnknownResult(AnnotationRequest)({ ...request, round: 1.5 }))).toContain('["round"]')
  expect(failure(Schema.decodeUnknownResult(AnnotationRequest)({ ...request, marks: [{ ...mark, n: 4.5 }] }))).toContain('["n"]')
  expect(failure(Schema.decodeUnknownResult(AnnotationRequest)({ ...request, marks: [{ ...mark, x: 0 }] }))).toContain('["y"]')
  expect(failure(Schema.decodeUnknownResult(AnnotationRequest)({ ...request, marks: [] }))).toContain("A mark or comment is required")
}))

it.effect.each([0, Number.MAX_SAFE_INTEGER])("names n when an annotation number is out of range (%s)", (n) => Effect.sync(() => {
  const mark = { kind: "single", sideId: "a", width: 390, x: 0, y: 0, w: 1, h: 1, n, note: "Read." }
  expect(failure(Schema.decodeUnknownResult(AnnotationRequest)({ round: 1, marks: [mark] }))).toContain('["marks"][0]["n"]')
}))

it.effect.each([
  { kind: "text", passage: { side: "before", start: 2, end: 8, quote: "exact!" } },
  { kind: "video", time: 2 },
])("names each forbidden region field on an agent $kind mark", (target) => Effect.sync(() => {
  const mark = { ...target, n: 1, note: "Read." }
  const request = { round: 1, marks: [mark] }
  expect(Schema.decodeUnknownSync(AnnotationRequest)(request)).toStrictEqual(request)
  for (const field of ["x", "y", "w", "h"]) {
    const result = Schema.decodeUnknownResult(AnnotationRequest)({ ...request, marks: [{ ...mark, [field]: 0 }] })
    expect(failure(result)).toContain(`["marks"][0]["${field}"]`)
  }
}))

it.effect.each([
  { kind: "single", sideId: "a", width: 390 },
  { kind: "before-after", sideId: "b", width: 390 },
  { kind: "batch", frameId: "first" },
  { kind: "variants", optionId: "first" },
])("names the missing region on a $kind image mark", (target) => Effect.sync(() => {
  const mark = { ...target, n: 1, note: "Read." }
  expect(failure(Schema.decodeUnknownResult(AnnotationRequest)({ round: 1, marks: [mark] }))).toContain('["marks"][0]["x"]')
}))

it.effect("exercises the recorded requests and responses through the reviews endpoints", () => {
  const api = HttpApi.make("review-desk").add(ReviewsGroup)
  let received: unknown
  let uploadIndex = 0
  let decisionIndex = 0
  let batchIndex = 0
  const uploadResults = [samples.uploadResult, samples.roundResult].map((value) => Schema.decodeUnknownSync(UploadResponse)(value))
  const decisionResults = samples.decisions.map((value) => Schema.decodeUnknownSync(DecisionResponse)(value))
  const batchResults = samples.batchResults.map((item) => Schema.decodeUnknownSync(FrameResponse)(item.response))
  const handlers = HttpApiBuilder.group(api, "reviews", (group) => group
    .handle("snapshot", (request) => { received = request.params; return Effect.succeed(Schema.decodeUnknownSync(SnapshotResponse)(samples.snapshot)) })
    .handle("upload", (request) => { received = request.payload; const result = uploadResults[uploadIndex++]; if (result === undefined) throw new Error("Missing upload response"); return Effect.succeed(result) })
    .handle("decide", (request) => { received = request; const result = decisionResults[decisionIndex++]; if (result === undefined) throw new Error("Missing decision response"); return Effect.succeed(result) })
    .handle("comment", (request) => { received = request; return Effect.succeed(Schema.decodeUnknownSync(CommentResponse)(samples.comment)) })
    .handle("withdraw", (request) => { received = request; return Effect.succeed(Schema.decodeUnknownSync(WithdrawResponse)(samples.withdrawResponse)) })
    .handle("saveMark", (request) => { received = request; return Effect.succeed(Schema.decodeUnknownSync(MarkerResponse)(samples.savedMark)) })
    .handle("saveAnnotation", (request) => {
      received = request
      return Effect.succeed(Schema.decodeUnknownSync(AnnotationResponse)({
        marks: [{ ...Schema.decodeUnknownSync(MarkerResponse)(samples.savedMark), author: "agent", n: 4, note: " Itt nézd. " }],
        comment: { ...Schema.decodeUnknownSync(CommentResponse)(samples.comment), author: "agent" },
      }))
    })
    .handle("editMark", (request) => { received = request; return Effect.succeed(Schema.decodeUnknownSync(MarkerResponse)(samples.editedMark)) })
    .handle("deleteMark", (request) => { received = request.params; return Effect.succeed(Schema.decodeUnknownSync(MarkerResponse)(samples.deletedMark)) })
    .handle("setFrameResult", (request) => { received = request; const result = batchResults[batchIndex++]; if (result === undefined) throw new Error("Missing batch response"); return Effect.succeed(result) })
    .handle("finishBatch", (request) => {
      received = request
      return Effect.succeed(Schema.decodeUnknownSync(DecisionResponse)(samples.decisions[1]))
    }))
  const fileSystem = FileSystem.layerNoop({ makeTempDirectoryScoped: () => Effect.succeed("/tmp"), sink: () => Sink.drain })
  const testLayer = HttpApiBuilder.layer(api).pipe(Layer.provideMerge(Layer.mergeAll(handlers, HttpServer.layerServices, fileSystem)))
  return Effect.acquireUseRelease(
    Effect.sync(() => HttpRouter.toWebHandler(testLayer, { disableLogger: true })),
    ({ handler }) => Effect.gen(function*() {
    const httpClient = HttpClient.make((request, _url, signal) => HttpClientRequest.toWeb(request, { signal }).pipe(
      Effect.tap((webRequest) => Effect.sync(() => {
        expect(new URL(webRequest.url).origin).toBe(contractConfig.reviewTestOrigin)
      })),
      Effect.flatMap((webRequest) => Effect.promise(() => handler(webRequest))),
      Effect.map((response) => HttpClientResponse.fromWeb(request, response)),
      Effect.mapError((cause) => new HttpClientError.HttpClientError({ reason: new HttpClientError.TransportError({ request, cause }) })),
    ))
    const client = yield* HttpApiClient.makeWith(api, { httpClient, baseUrl: contractConfig.reviewTestOrigin })
    const params = Schema.decodeUnknownSync(ReviewParams)(samples.snapshotRequest)
    expect(yield* client.reviews.snapshot({ params })).toStrictEqual(samples.snapshot)
    expect(received).toStrictEqual(params)
    for (const [index, meta] of [samples.upload, samples.round].entries()) {
      const form = new FormData()
      form.set("meta", JSON.stringify(meta))
      form.set("file", new Blob([Uint8Array.from(samples.media.whole)]), "review.zip")
      const result = yield* client.reviews.upload({ payload: form })
      expect(result).toStrictEqual(index === 0 ? samples.uploadResult : samples.roundResult)
      const decoded = Schema.decodeUnknownSync(Schema.Struct({ meta: UploadMeta, file: Schema.Unknown }))(received)
      expect(decoded.meta).toStrictEqual(meta)
      expect(decoded.file).toBeDefined()
      if (index === 1) {
        expect(result.reviewId).toBe("R-1")
        expect(result.round).toBe(2)
        expect(result.warnings).toStrictEqual(["320-nak jelölve, 400 képpontnak mérve"])
        expect(result.earlierDecisions[0]?.outcome).toBe("accepted-with-changes")
      }
    }
    for (const [index, sample] of samples.decisionRequests.entries()) {
      const payload = Schema.decodeUnknownSync(DecisionRequest)(sample)
      expect(yield* client.reviews.decide({ params, payload })).toStrictEqual(samples.decisions[index])
      expect(received).toMatchObject({ params, payload: sample })
    }
    const comment = { author: "user", text: "Why did the button move up?" }
    const commentPayload = Schema.decodeUnknownSync(CommentRequest)(comment)
    expect(yield* client.reviews.comment({ params, payload: commentPayload })).toStrictEqual(samples.comment)
    expect(received).toMatchObject({ params, payload: comment })
    const withdrawal = Schema.decodeUnknownSync(WithdrawRequest)(samples.withdrawRequest)
    expect(yield* client.reviews.withdraw({ params, payload: withdrawal })).toStrictEqual(samples.withdrawResponse)
    expect(received).toMatchObject({ params, payload: samples.withdrawRequest })
    const save = Schema.decodeUnknownSync(SaveMarkRequest)(samples.saveMark)
    expect(yield* client.reviews.saveMark({ params, payload: save })).toStrictEqual(samples.savedMark)
    expect(received).toMatchObject({ params, payload: samples.saveMark })
    const annotation = Schema.decodeUnknownSync(AnnotationRequest)({
      round: 1, marks: [{ ...save, n: 4, note: " Itt nézd. " }], comment: comment.text,
    })
    expect(yield* client.reviews.saveAnnotation({ params, payload: annotation })).toMatchObject({
      marks: [{ n: 4, note: " Itt nézd. ", author: "agent" }], comment: { text: comment.text, author: "agent" },
    })
    expect(received).toMatchObject({ params, payload: annotation })
    const markParams = Schema.decodeUnknownSync(MarkParams)(samples.deleteMark)
    const edit = Schema.decodeUnknownSync(EditMarkRequest)(samples.editMark)
    expect(yield* client.reviews.editMark({ params: markParams, payload: edit })).toStrictEqual(samples.editedMark)
    expect(received).toMatchObject({ params: markParams, payload: samples.editMark })
    expect(yield* client.reviews.deleteMark({ params: markParams })).toStrictEqual(samples.deletedMark)
    expect(received).toStrictEqual(samples.deleteMark)
    for (const sample of samples.batchResults) {
      const frame = Schema.decodeUnknownSync(FrameResponse)(sample.response)
      const frameParams = { ...params, frameId: frame.id }
      const payload = Schema.decodeUnknownSync(BatchResultRequest)(sample.request)
      expect(yield* client.reviews.setFrameResult({ params: frameParams, payload })).toStrictEqual(sample.response)
      expect(received).toMatchObject({ params: frameParams, payload: sample.request })
    }
    expect(yield* client.reviews.finishBatch({ params })).toStrictEqual(samples.decisions[1])
    expect(received).toMatchObject({ params })
    expect(received).not.toHaveProperty("payload")
    }),
    ({ dispose }) => Effect.promise(dispose),
  )
})


it.effect("returns typed refusal and not found errors with their HTTP statuses", () => {
  const api = HttpApi.make("review-desk").add(ReviewsGroup)
  const handlers = HttpApiBuilder.group(api, "reviews", (group) => group
    .handle("snapshot", () => Effect.die("Unexpected snapshot"))
    .handle("upload", () => Effect.die("Unexpected upload"))
    .handle("decide", () => Effect.fail(new Refused({ reason: "option" })))
    .handle("comment", () => Effect.die("Unexpected comment"))
    .handle("withdraw", () => Effect.fail(new HttpApiError.NotFound({})))
    .handle("saveMark", ({ params }) => params.reviewId === "missing"
      ? Effect.fail(new HttpApiError.NotFound()) : Effect.fail(new Refused({ reason: "kind" })))
    .handle("saveAnnotation", ({ params }) => params.reviewId === "missing"
      ? Effect.fail(new HttpApiError.NotFound()) : Effect.fail(new Refused({ reason: "round" })))
    .handle("editMark", ({ params }) => params.markerId === "missing"
      ? Effect.fail(new HttpApiError.NotFound()) : Effect.fail(new Refused({ reason: "author" })))
    .handle("deleteMark", ({ params }) => params.markerId === "missing"
      ? Effect.fail(new HttpApiError.NotFound()) : Effect.fail(new Refused({ reason: "author" })))
    .handle("setFrameResult", ({ params }) => params.frameId === "missing"
      ? Effect.fail(new HttpApiError.NotFound()) : Effect.fail(new Refused({ reason: "note" })))
    .handle("finishBatch", ({ params }) => params.reviewId === "missing"
      ? Effect.fail(new HttpApiError.NotFound()) : Effect.fail(new Refused({ reason: "unreviewed" }))))
  return Effect.gen(function*() {
    const client = yield* HttpApiTest.groups(api, ["reviews"])
    const params = Schema.decodeUnknownSync(ReviewParams)(samples.snapshotRequest)
    const decision = { params, payload: Schema.decodeUnknownSync(DecisionRequest)(samples.decisionRequests[0]) }
    const withdrawal = { params, payload: Schema.decodeUnknownSync(WithdrawRequest)(samples.withdrawRequest) }
    expect((yield* client.reviews.decide({ ...decision, responseMode: "response-only" })).status).toBe(409)
    expect(yield* client.reviews.decide(decision).pipe(Effect.flip)).toStrictEqual(new Refused({ reason: "option" }))
    expect((yield* client.reviews.withdraw({ ...withdrawal, responseMode: "response-only" })).status).toBe(404)
    expect(yield* client.reviews.withdraw(withdrawal).pipe(Effect.flip)).toStrictEqual(new HttpApiError.NotFound({}))
    const save = { params, payload: Schema.decodeUnknownSync(SaveMarkRequest)(samples.saveMark) }
    const annotation = { params, payload: { round: 1, marks: [], comment: "Reply" } }
    const markParams = Schema.decodeUnknownSync(MarkParams)(samples.deleteMark)
    const edit = { params: markParams, payload: Schema.decodeUnknownSync(EditMarkRequest)(samples.editMark) }
    const remove = { params: markParams }
    const missingReview = { ...save, params: { reviewId: "missing" } }
    const missingMark = { ...markParams, markerId: "missing" }
    for (const [endpoint, refused, missing, expected] of [
      ["saveMark", client.reviews.saveMark(save).pipe(Effect.flip),
        client.reviews.saveMark({ ...missingReview, responseMode: "response-only" }), "kind"],
      ["saveAnnotation", client.reviews.saveAnnotation(annotation).pipe(Effect.flip),
        client.reviews.saveAnnotation({ ...annotation, params: { reviewId: "missing" }, responseMode: "response-only" }), "round"],
      ["editMark", client.reviews.editMark(edit).pipe(Effect.flip),
        client.reviews.editMark({ ...edit, params: missingMark, responseMode: "response-only" }), "author"],
      ["deleteMark", client.reviews.deleteMark(remove).pipe(Effect.flip),
        client.reviews.deleteMark({ params: missingMark, responseMode: "response-only" }), "author"],
      ["setFrameResult", client.reviews.setFrameResult({
        params: { ...params, frameId: "frame-01" }, payload: { verdict: "change" },
      }).pipe(Effect.flip), client.reviews.setFrameResult({
        params: { ...params, frameId: "missing" }, payload: { verdict: "ok" }, responseMode: "response-only",
      }), "note"],
      ["finishBatch", client.reviews.finishBatch({ params }).pipe(Effect.flip),
        client.reviews.finishBatch({ params: { reviewId: "missing" }, responseMode: "response-only" }), "unreviewed"],
    ] as const) {
      expect(yield* refused, endpoint).toStrictEqual(new Refused({ reason: expected }))
      expect((yield* missing).status, endpoint).toBe(404)
    }
  }).pipe(Effect.provide(Layer.mergeAll(handlers, HttpServer.layerServices)))
})
