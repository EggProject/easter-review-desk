import { it } from "@effect/vitest"
import { Effect, Layer, Result, Schema, Struct } from "effect"
import { HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiError, HttpApiTest } from "effect/http-api"
import { expect } from "vitest"
import { Submission } from "../../../src/domain/submission.ts"
import { AssignmentRequest, SubmitRequest } from "../../../src/http/submissions/requests.ts"
import { SubmissionsGroup } from "../../../src/http/submissions/group.ts"
import { SubmissionAssignmentRefused, SubmissionInputRefused } from "../../../src/http/submissions/responses.ts"
import samples from "../tasks/samples.json"
import submissions from "./samples.json"

const submitRequest = Struct.omit(samples.submission, ["id", "sentAt"])

it.effect("preserves submissions with each assignment", () => Effect.sync(() => {
  for (const value of submissions) expect(Schema.encodeSync(Submission)(Schema.decodeUnknownSync(Submission)(value))).toStrictEqual(value)
  expect(Schema.encodeSync(SubmitRequest)(Schema.decodeUnknownSync(SubmitRequest)(submitRequest))).toStrictEqual(submitRequest)
  for (const assignment of [{ sessionId: "worker-27" }, { issueKey: "SHOP-1" }, { sessionId: "worker-27", issueKey: "SHOP-1" }]) expect(Schema.encodeSync(AssignmentRequest)(Schema.decodeUnknownSync(AssignmentRequest)(assignment))).toStrictEqual(assignment)
}))

it.effect("sends and assigns a submission and decodes declared refusals over typed HTTP", () => {
  const api = HttpApi.make("desk").add(SubmissionsGroup)
  const submission = Schema.decodeUnknownSync(SubmitRequest)(submitRequest)
  const missingPicture = new SubmissionInputRefused({
    reason: "missing-or-invalid-screenshot", message: "A valid screenshot is required.",
  })
  const alreadyAssigned = new SubmissionAssignmentRefused({
    reason: "already-assigned", message: "The submission is already assigned.",
  })
  const handlers = HttpApiBuilder.group(api, "submissions", (group) => group
    .handle("submit", ({ payload }) => payload.marks.some(({ picture }) => picture.src === "")
      ? missingPicture
      : Effect.succeed({ ...payload, id: samples.submission.id, sentAt: samples.submission.sentAt }))
    .handle("assign", ({ params, payload }) => {
      if (params.submissionId === "missing") return new HttpApiError.NotFound()
      if (params.submissionId === "assigned") return alreadyAssigned
      return Effect.succeed({ ...samples.submission, ...payload })
    }))
  const target = { sessionId: "worker-27", issueKey: "SHOP-1" }
  return Effect.gen(function*() {
    const client = yield* HttpApiTest.groups(api, ["submissions"])
    expect(yield* client.submissions.submit({ payload: submission })).toStrictEqual(samples.submission)
    expect(yield* client.submissions.assign({ params: { submissionId: "s-1" }, payload: target }))
      .toStrictEqual({ ...samples.submission, ...target })
    const marks = submission.marks.map((mark) => ({ ...mark, picture: { ...mark.picture, src: "" } }))
    expect(yield* client.submissions.submit({ payload: { ...submission, marks } }).pipe(Effect.flip))
      .toMatchObject({ _tag: "SubmissionInputRefused", reason: "missing-or-invalid-screenshot", message: missingPicture.message })
    expect(yield* client.submissions.assign({ params: { submissionId: "assigned" }, payload: target }).pipe(Effect.flip))
      .toMatchObject({ _tag: "SubmissionAssignmentRefused", reason: "already-assigned", message: alreadyAssigned.message })
    expect(yield* client.submissions.assign({ params: { submissionId: "missing" }, payload: target }).pipe(Effect.flip))
      .toMatchObject({ _tag: "NotFound" })
  }).pipe(Effect.provide(Layer.mergeAll(handlers, HttpServer.layerServices)))
})

it.effect("accepts a submission carrying only the request fields", () => Effect.sync(() => {
  const decoded = Schema.decodeUnknownSync(SubmitRequest)(submitRequest)
  expect(decoded).not.toHaveProperty("id")
  expect(decoded).not.toHaveProperty("sentAt")
  expect(Schema.encodeSync(SubmitRequest)(decoded)).toStrictEqual(submitRequest)
}))

it.effect("rejects a missing screenshot, empty marks and empty assignment at their fields", () => Effect.sync(() => {
  const missing = Schema.decodeUnknownResult(SubmitRequest)({ ...submitRequest, marks: [{ note: "Missing" }] })
  if (Result.isSuccess(missing)) throw new Error("Expected decoding failure")
  expect(missing.failure.message).toContain('["marks"][0]["picture"]')
  const noMarks = Schema.decodeUnknownResult(SubmitRequest)({ ...submitRequest, marks: [] })
  if (Result.isSuccess(noMarks)) throw new Error("Expected decoding failure")
  expect(noMarks.failure.message).toContain('["marks"]')
  const empty = Schema.decodeUnknownResult(AssignmentRequest)({})
  if (Result.isSuccess(empty)) throw new Error("Expected decoding failure")
  expect(empty.failure.message).toContain('["sessionId"]')
}))
