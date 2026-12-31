import { AnnotationResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { expect, it } from "@effect/vitest"
import { Effect, Schema, Struct } from "effect"
import { openFrames } from "../../events/frames.ts"
import { openEventHttp } from "../../events/http.ts"
import { inBatchStore } from "../batch/store.ts"
import { form, json, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { send } from "./requests.ts"
import { textItem, textMark } from "./samples.ts"
import { readFixtureState } from "./state.ts"

it.effect("publishes one committed review with its marks and comment and skips refused annotations", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const { reviewId, round } = yield* upload(request, form(textItem), "annotation target")
    const next = yield* openFrames(request)
    expect((yield* next).kind).toBe("snapshot")
    const mark = { ...Struct.omit(textMark, ["author", "x", "y", "w", "h"]), n: 4 }
    const path = `${reviewId}/annotation`
    const refused = yield* send(request, path, "POST", { round, marks: [mark, mark] })
    expect(refused.status).toBe(409)
    expect(yield* json(refused)).toStrictEqual({ _tag: "Refused", reason: "number" })

    const response = yield* send(request, path, "POST", { round, marks: [mark], comment: "Committed together." })
    expect(response.status).toBe(200)
    const saved = Schema.decodeUnknownSync(AnnotationResponse)(yield* json(response))
    expect(yield* next).toMatchObject({ kind: "review", review: {
      id: reviewId, markers: saved.marks, comments: [saved.comment],
    } })
    const state = yield* readFixtureState(reviewId)
    expect(state.markers).toStrictEqual(saved.marks)
    expect(state.comments).toStrictEqual([saved.comment])

    const following = yield* upload(request, form({ ...textItem, title: "Next committed review" }), "event sentinel")
    expect(yield* next).toMatchObject({ kind: "review", review: { id: following.reviewId } })
  })))
