import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { decide, form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openFrames } from "./frames.ts"
import { openEventHttp } from "./http.ts"

it.effect("starts SSE with the full saved snapshot and the expected review and decision IDs", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const waiting = yield* upload(request, form({ ...textItem, title: "Waiting item" }), "waiting item")
    const closed = yield* upload(request, form({ ...textItem, title: "Closed item" }), "closed item")
    const decision = yield* decide(request, closed.reviewId, "Use the new wording.")
    const next = yield* openFrames(request)
    const first = yield* next

    expect(first.kind, "first SSE frame").toBe("snapshot")
    if (first.kind !== "snapshot") throw new Error(`Expected a snapshot, received ${JSON.stringify(first)}`)
    const { reviews, ...rest } = first.state
    expect(rest).toStrictEqual({
      decisions: [decision], submissions: [],
      sessions: [{ id: "review-session", folder: "" }],
      issues: [{ key: "SHOP-101", title: "" }],
    })
    expect(reviews.map(({ id }) => id)).toStrictEqual([waiting.reviewId, closed.reviewId].sort())
    expect(reviews.find(({ id }) => id === waiting.reviewId)).toMatchObject({
      ...textItem, title: "Waiting item", status: "waiting-user", comments: [], markers: [],
    })
    expect(reviews.find(({ id }) => id === closed.reviewId)).toMatchObject({
      ...textItem, title: "Closed item", status: "waiting-agent", decisionId: decision.id, comments: [], markers: [],
    })
  })))
