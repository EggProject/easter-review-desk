import { expect } from "@effect/vitest"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { migrations } from "../../../../src/runtime/store.ts"
import { migrate, saveSession } from "@easter-review-desk/storage/storage"
import { decodeDecision, send } from "../../../reviews/batch/requests.ts"
import { base, form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { prepareBatch } from "./golden-batch.ts"
import { closeHistoricalReview, openHistoricalReview } from "./golden-history.ts"
import type { GoldenWire } from "./golden-wire.ts"
import { decide } from "./seed.ts"

const existing = ["empty-rejection", "stored-rejection", "stored-batch"]
const fresh = ["new-rejection", "new-batch"]
export const reviewIds = [...existing, ...fresh]

export const prepareDecisions = Effect.fnUntraced(function* (folder: string, wire: GoldenWire) {
  const sql = yield* SqlClient.SqlClient
  yield* migrate(migrations.slice(0, 9))
  yield* saveSession(base.sessionId)
  const started: Buffer[] = []

  const prepare = Effect.fnUntraced(function* (reviewId: string) {
    yield* sql`INSERT INTO review_identity (id) VALUES (${reviewId})`
    const historical = existing.includes(reviewId)
    if (historical) yield* openHistoricalReview(wire.request, folder, reviewId)
    else if (reviewId === "new-batch") yield* prepareBatch(wire.request, folder, reviewId)
    else yield* upload(wire.request, form({ ...textItem, reviewId }), reviewId)

    const task = yield* wire.call("review_follow", { review_id: reviewId })
    expect(task.result).toMatchObject({ taskId: reviewId + ":1", resultType: "task", status: "working" })
    started.push(task.bytes)

    if (historical) yield* closeHistoricalReview(reviewId)
    else if (reviewId === "new-batch") yield* decodeDecision(yield* send(wire.request, "POST", reviewId + "/frames/finish"))
    else yield* decide(wire.request, reviewId, { outcome: "rejected", note: "Please revisit " + reviewId + "." })
  })

  for (const id of existing) yield* prepare(id)
  expect(yield* migrate(migrations)).toStrictEqual([
    [10, "no-option-label"], [11, "batch-summary"], [12, "whole-element-marks"], [13, "better-auth"], [14, "login-attempts"], [15, "eggproject-theme"], [16, "extension-connection"],
  ])
  expect(yield* sql`SELECT option_label, CASE WHEN batch IS NULL THEN 0 ELSE 1 END AS "hasBatch" FROM review_decision ORDER BY id`).toStrictEqual([
    { option_label: "", hasBatch: 0 }, { option_label: "no-option", hasBatch: 0 }, { option_label: "", hasBatch: 1 },
  ])
  for (const id of fresh) yield* prepare(id)
  return started
})
