import { it } from "@effect/vitest"
import { Effect, Layer, Result, Schema } from "effect"
import { HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiTest } from "effect/http-api"
import { expect } from "vitest"
import { Submission } from "../../../src/domain/submission.ts"
import { AssignmentRequest, SubmitRequest } from "../../../src/http/submissions/requests.ts"
import { SubmissionsGroup } from "../../../src/http/submissions/group.ts"
import samples from "../tasks/samples.json"
import submissions from "./samples.json"

it.effect("preserves submissions with each assignment", () => Effect.sync(() => {
  for (const value of submissions) expect(Schema.encodeSync(Submission)(Schema.decodeUnknownSync(Submission)(value))).toStrictEqual(value)
  expect(Schema.encodeSync(SubmitRequest)(Schema.decodeUnknownSync(SubmitRequest)(samples.submission))).toStrictEqual(samples.submission)
  for (const assignment of [{ sessionId: "worker-27" }, { issueKey: "SHOP-1" }, { sessionId: "worker-27", issueKey: "SHOP-1" }]) expect(Schema.encodeSync(AssignmentRequest)(Schema.decodeUnknownSync(AssignmentRequest)(assignment))).toStrictEqual(assignment)
}))

it.effect("sends and assigns a submission over typed HTTP", () => {
  const api = HttpApi.make("desk").add(SubmissionsGroup)
  const submission = Schema.decodeUnknownSync(SubmitRequest)(samples.submission)
  const handlers = HttpApiBuilder.group(api, "submissions", (group) => group
    .handle("submit", ({ payload }) => Effect.succeed(payload))
    .handle("assign", ({ payload }) => Effect.succeed({ ...submission, ...payload })))
  return Effect.gen(function*() {
    const client = yield* HttpApiTest.groups(api, ["submissions"])
    expect(yield* client.submissions.submit({ payload: submission })).toStrictEqual(samples.submission)
    expect(yield* client.submissions.assign({ params: { submissionId: "s-1" }, payload: { sessionId: "worker-27", issueKey: "SHOP-1" } })).toStrictEqual({ ...samples.submission, sessionId: "worker-27", issueKey: "SHOP-1" })
  }).pipe(Effect.provide(Layer.mergeAll(handlers, HttpServer.layerServices)))
})

it.effect("rejects a missing screenshot and empty assignment at their fields", () => Effect.sync(() => {
  const missing = Schema.decodeUnknownResult(SubmitRequest)({ ...samples.submission, marks: [{ note: "Missing" }] })
  if (Result.isSuccess(missing)) throw new Error("Expected decoding failure")
  expect(missing.failure.message).toContain('["marks"][0]["picture"]')
  const empty = Schema.decodeUnknownResult(AssignmentRequest)({})
  if (Result.isSuccess(empty)) throw new Error("Expected decoding failure")
  expect(empty.failure.message).toContain('["sessionId"]')
}))
