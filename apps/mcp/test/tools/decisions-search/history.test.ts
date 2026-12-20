import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { SnapshotResponse, WithdrawResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { DecisionsSearchResult } from "@easter-review-desk-mcp/contract/mcp/decisions-search"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/wire-values"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { at, earlier, textItem } from "../../../../server/test/queries/sample.ts"
import { readJson, seedDecision, uploadReview } from "../../../../server/test/queries/seed.ts"
import { withQueryServer, withStdio } from "./fixture.ts"

const original = {
  id: "decision-original", reviewId: "review-history", reviewTitle: "Product card review",
  issueKey: "SHOP-HISTORY", sessionId: "session-two", outcome: "accepted-with-changes",
  optionId: "b", optionLabel: "b", note: "mehet, de a gombot javítsd 1280-on", at: earlier,
} satisfies Decision
const path = reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(original.reviewId))
const decodeSnapshot = Schema.decodeUnknownSync(SnapshotResponse)
const decodeWithdrawal = Schema.decodeUnknownSync(WithdrawResponse)
const decodeResult = Schema.decodeUnknownSync(DecisionsSearchResult, mcpParseOptions)

it.effect("keeps decision-original searchable and preserves both rounds after a real withdrawal", () =>
  withQueryServer((request, address) => Effect.gen(function* () {
    yield* seedDecision(request, original)
    yield* uploadReview(request, original.reviewId, {
      ...textItem, sessionId: original.sessionId, issueKey: original.issueKey, summary: "Updated button",
    })
    const before = decodeSnapshot(yield* readJson(yield* request(path)))
    expect(before.rounds).toStrictEqual([
      { n: 1, at: earlier, summary: "", outcome: original.outcome, note: original.note },
      { n: 2, at, summary: "Updated button" },
    ])

    const reason = "Replaced by another proposal"
    const withdrawal = yield* request(reviewsRoutes.withdraw.replace(":reviewId", encodeURIComponent(original.reviewId)), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason }),
    })
    expect(withdrawal.status).toBe(200)
    expect(decodeWithdrawal(yield* readJson(withdrawal))).toStrictEqual({
      reviewId: original.reviewId, status: "superseded", reason,
    })

    yield* Effect.promise(() => withStdio(address, async (search) => {
      const result = decodeResult(await search({ issue: original.issueKey }))
      expect(result.structuredContent.decisions).toStrictEqual([{
        id: "decision-original", outcome: "accepted-with-changes", optionLabel: "b",
        note: "mehet, de a gombot javítsd 1280-on", reviewTitle: "Product card review", at: earlier,
      }])
    }))
    const after = decodeSnapshot(yield* readJson(yield* request(path)))
    expect(after.status).toBe("superseded")
    expect(after.rounds).toStrictEqual(before.rounds)
  })))
