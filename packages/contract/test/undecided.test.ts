import { expect, it } from "@effect/vitest"
import { isUndecided } from "../src/http/tasks/results.ts"

it("only decided results require a decision", () => {
  expect(isUndecided("decided")).toBe(false)
  expect(isUndecided("waiting-user")).toBe(true)
  expect(isUndecided("waiting-agent")).toBe(true)
  expect(isUndecided("superseded")).toBe(true)
})
