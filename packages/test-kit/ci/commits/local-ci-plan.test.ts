import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readBrowserMatrix, readPlan, readTasks } from "../../../../_github/scripts/commits/local-ci-plan.ts"

it.effect("decodes the existing planner outputs including empty selections", () => Effect.sync(() => {
  expect(readPlan("install false\n")).toEqual({ install: false, checks: [] })
  expect(readTasks("", [])).toEqual([])
  expect(readBrowserMatrix('{"include":[]}')).toEqual([])
}))

it.effect("rejects malformed, contradictory and duplicate selections", () => Effect.sync(() => {
  expect(() => readPlan("install false\ncheck ci-affected\n")).toThrow()
  expect(() => readPlan("install true\ncheck unidentified\n")).toThrow()
  expect(() => readTasks("task @example/web#test\n", ["ci-affected"])).toThrow()
  expect(() => readTasks("task --affected\n", [])).toThrow()
  expect(() => readBrowserMatrix(JSON.stringify({ include: [
    { id: 1, suites: "image-pair", prerequisites: "" },
    { id: 2, suites: "image-pair", prerequisites: "" },
  ] }))).toThrow()
  expect(() => readBrowserMatrix(JSON.stringify({ include: [
    { id: 1, suites: "image-pair", prerequisites: "--force" },
  ] }))).toThrow()
}))
