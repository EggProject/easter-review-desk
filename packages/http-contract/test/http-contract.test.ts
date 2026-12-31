import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { OpenApi } from "effect/http-api"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { isPreferencesPatch } from "@easter-review-desk/http-contract/preferences/preferences"
import { DecisionFilters } from "@easter-review-desk/http-contract/queries/shapes"

it.effect("exposes decision search and checks its calendar bounds", () => Effect.sync(() => {
  expect(OpenApi.fromApi(ReviewDeskApi).paths["/api/decisions"]?.get).toBeDefined()
  const valid = Schema.is(DecisionFilters)
  expect(valid({ from: "2024-02-29T10:00:00Z" })).toBe(true)
  expect(valid({ from: "2025-02-29T10:00:00Z" })).toBe(false)
}))

it.effect("rejects an invalid language or a patch with unexpected properties", () => Effect.sync(() => {
  expect(isPreferencesPatch({ language: "hu" })).toBe(true)
  for (const input of [{ language: 3 }, { language: "hu", unknown: true }, {}, null, undefined]) {
    expect(isPreferencesPatch(input)).toBe(false)
  }
}))
