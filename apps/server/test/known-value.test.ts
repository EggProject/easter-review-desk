import { expect, it } from "@effect/vitest"
import { isKnownValue } from "../src/queries/desk-snapshot.ts"

it("omits only absent and empty snapshot labels", () => {
  expect(isKnownValue(undefined)).toBe(false)
  expect(isKnownValue("")).toBe(false)
  expect(isKnownValue(" ")).toBe(true)
  expect(isKnownValue("a")).toBe(true)
})
