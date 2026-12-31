import { expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { OpenApi } from "effect/http-api"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { DecisionFilters, DecisionResults, SessionReviews } from "@easter-review-desk/http-contract/queries/shapes"
import { ReviewNotFoundResponse } from "@easter-review-desk/http-contract/reviews/responses"

it("declares both query routes and the six optional search parameters", () => {
  const { paths } = OpenApi.fromApi(ReviewDeskApi)
  expect(paths["/api/decisions"]?.get?.parameters.map(({ in: location, name, required }) =>
    [location, name, required])).toStrictEqual([
    ["query", "text", false], ["query", "issue", false], ["query", "outcome", false],
    ["query", "labels", false], ["query", "from", false], ["query", "to", false],
  ])
  expect(paths["/api/sessions/{sessionId}/reviews"]?.get?.parameters).toStrictEqual([{
    in: "path", name: "sessionId", required: true, schema: { type: "string", minLength: 1 },
  }])
})

it("checks filter values, the MCP row shapes and the declared review-not-found body", () => {
  const filters = Schema.decodeUnknownSync(DecisionFilters)
  expect(filters({})).toStrictEqual({})
  expect(() => filters({ labels: "{}" })).toThrow()
  expect(() => filters({ from: "2026-02-31T12:00:00Z" })).toThrow()
  expect(() => filters({ outcome: "approved" })).toThrow()
  const decision = { id: "D-0001", outcome: "accepted", optionLabel: "B", note: "Mehet.",
    reviewTitle: "Kártya", at: "2026-01-03T12:00:00Z" }
  expect(Schema.decodeUnknownSync(DecisionResults)({ decisions: [decision] })).toStrictEqual({ decisions: [decision] })
  expect(() => Schema.decodeUnknownSync(SessionReviews)({ reviews: [{ id: "r", status: "unknown" }] })).toThrow()
  expect(Schema.decodeUnknownSync(ReviewNotFoundResponse)({
    _tag: "ReviewNotFound", reason: "missing-review", reviewId: "review-missing",
  })).toMatchObject({ reason: "missing-review", reviewId: "review-missing" })
})
