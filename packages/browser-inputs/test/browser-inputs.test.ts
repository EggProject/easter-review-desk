import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { modulePath } from "../src/browser-inputs.ts"
import { fixtureAssets } from "../src/fixture-assets.ts"
import { browserSuites } from "../src/suites.ts"

it.effect("resolves public dependencies and rejects unknown workspaces", () => Effect.sync(() => {
  const file = "packages/test-kit/browser/decision-history/history.spec.ts"
  expect(modulePath(file, "@easter-review-desk/test-fixtures/browser/decision-history/cases"))
    .toBe("packages/test-fixtures/src/browser/decision-history/cases.ts")
  expect(() => modulePath(file, "@easter-review-desk/unknown/name")).toThrow("missing workspace")
  expect(modulePath(file, "node:path")).toBeUndefined()
}))

it.effect("selects only the two decision pictures and fails closed on an incomplete snapshot", () => Effect.sync(() => {
  expect(browserSuites()).toContain("decision-history")
  expect(fixtureAssets("decision-history")).toEqual([
    "packages/test-kit/fixtures/prototype/media/picture-2.svg",
    "packages/test-kit/fixtures/prototype/media/picture-7.svg",
  ])
  expect(() => fixtureAssets("image-pair", '{"reviews":[]}')).toThrow("Missing fixture review: r-price")
  expect(() => fixtureAssets("app-shell", '{"reviews":[null]}')).toThrow()
  expect(fixtureAssets("ci-browser-smoke")).toContain("packages/test-kit/browser/chrome-driver/extension/worker.js")
}))
