import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { mcpParseOptions, tools } from "@easter-review-desk/mcp-contract/mcp-contract"

it.effect("rejects foreign keys and invalid calendar dates in tool inputs", () => Effect.sync(() => {
  const get = Schema.decodeUnknownSync(tools.review_get.input, mcpParseOptions)
  expect(get({})).toEqual({})
  expect(get({ review_id: "r1" })).toEqual({ review_id: "r1" })
  for (const input of [{ language: 3 }, { review_id: 3 }, null, undefined]) expect(() => get(input)).toThrow()
  const search = Schema.is(tools.decisions_search.input)
  expect(search({ period: { from: "2024-02-29T10:00:00Z" } })).toBe(true)
  expect(search({ period: { from: "2025-02-29T10:00:00Z" } })).toBe(false)
}))
