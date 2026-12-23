import { vi } from "vitest"
import { checks } from "../../../../.github/scripts/config.ts"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { isTaskId, record, strings, readBrowserMatrix, readGraph, readPlan, readSummary, readTasks } from "../../../../.github/scripts/commits/local-ci-plan.ts"

// These fixtures exercise a four-group matrix, including its overflow boundary.
vi.mock(import("../../../../.github/scripts/config.ts"), async original => {
  const settings = await original()
  return { ...settings, planner: { ...settings.planner, maxBrowserGroups: 4 } }
})

it.effect("decodes the existing planner outputs including empty selections", () => Effect.sync(() => {
  expect(readPlan("install false\n")).toEqual({ install: false, checks: [] })
  expect(readTasks("", [])).toEqual([])
  expect(readBrowserMatrix('{"include":[]}')).toEqual([])
}))

it.effect("rejects malformed, contradictory and duplicate selections", () => Effect.sync(() => {
  expect(() => readPlan("install false\ncheck " + checks.affected + "\n")).toThrow()
  expect(() => readPlan("install true\ncheck unidentified\n")).toThrow()
  expect(() => readTasks("task @example/web#test\n", [checks.affected])).toThrow()
  expect(() => readTasks("task --affected\n", [])).toThrow()
  expect(() => readBrowserMatrix(JSON.stringify({ include: [
    { id: 1, suites: "image-pair", prerequisites: "" },
    { id: 2, suites: "image-pair", prerequisites: "" },
  ] }))).toThrow()
  expect(() => readBrowserMatrix(JSON.stringify({ include: [
    { id: 1, suites: "image-pair", prerequisites: "--force" },
  ] }))).toThrow()
}))

const group = (id: number, suites: string, prerequisites = "") => ({ id, suites, prerequisites })
const matrix = (...include: unknown[]) => JSON.stringify({ include })

it.effect("accepts four round-robin groups and rejects a fifth, unbalanced or reordered groups", () => Effect.sync(() => {
  expect(readBrowserMatrix(matrix(group(1, "a e", "@x/web#build"), group(2, "b"), group(3, "c"), group(4, "d"))))
    .toEqual([
      { id: 1, suites: ["a", "e"], prerequisites: ["@x/web#build"] },
      { id: 2, suites: ["b"], prerequisites: [] },
      { id: 3, suites: ["c"], prerequisites: [] },
      { id: 4, suites: ["d"], prerequisites: [] },
    ])
  expect(() => readBrowserMatrix(matrix(group(1, "a"), group(2, "b"), group(3, "c"), group(4, "d"), group(5, "e"))))
    .toThrow("invalid browser matrix")
  expect(() => readBrowserMatrix(matrix(group(1, "a b c"), group(2, "d")))).toThrow("unbalanced browser groups")
  expect(() => readBrowserMatrix(matrix(group(1, "a c"), group(2, "b")))).toThrow("unbalanced browser groups")
  expect(() => readBrowserMatrix(matrix(group(1, "b"), group(2, "a")))).toThrow("unbalanced browser groups")
  expect(() => readBrowserMatrix(matrix(group(1, "a c"), group(2, "b d e")))).toThrow("unbalanced browser groups")
}))

it.effect("rejects malformed group IDs, suites and prerequisite IDs", () => Effect.sync(() => {
  for (const bad of [
    matrix(group(2, "a")), matrix({ ...group(1, "a"), id: "1" }), matrix(group(1, "A")),
    matrix(group(1, "a", "web#build ")), matrix(group(1, "a", "@x/web#build @x/api#build")),
    matrix(group(1, "a", "@x/web#build @x/web#build")), matrix(group(1, "a", "@X/web#build")),
    matrix(group(1, "a", "-x#build")), matrix(group(1, "a", "@-x/web#build")), matrix(group(1, "a", "@x/web#test")),
  ]) {
    expect(() => readBrowserMatrix(bad)).toThrow()
  }
}))

const task = (taskId: string, extra: object = {}) => ({ taskId, hash: "0123456789abcdef", directory: "apps/web",
  outputs: ["dist/**"], dependencies: [], execution: { exitCode: 0 }, cache: { status: "MISS" }, ...extra })
const summary = (...tasks: object[]) => JSON.stringify({ turboVersion: "2.11.10", tasks })

it.effect("accepts only a summary that executed exactly the planned tasks", () => Effect.sync(() => {
  expect(readSummary(summary(task("@x/web#test"), task("@x/api#test")), ["@x/api#test", "@x/web#test"]).tasks.map(({ taskId }) => taskId))
    .toEqual(["@x/web#test", "@x/api#test"])
  expect(readSummary(summary(), []).tasks).toEqual([])
  expect(() => readSummary(summary(task("@x/web#test")), ["@x/web#test", "@x/api#test"])).toThrow("differs from the plan")
  expect(() => readSummary(summary(task("@x/web#test"), task("@x/api#build")), ["@x/web#test"])).toThrow("differs from the plan")
  expect(() => readSummary(summary(task("@x/web#test"), task("@x/web#test")), ["@x/web#test"])).toThrow("differs from the plan")
  expect(() => readSummary(summary(task("@x/web#test", { cache: { status: "HIT" } })), ["@x/web#test"])).toThrow("cache HIT")
  expect(() => readSummary(summary(task("@x/web#test", { execution: { exitCode: 1 } })), ["@x/web#test"])).toThrow("exit 1")
  expect(() => readSummary(summary(task("@x/web#test", { execution: undefined })), ["@x/web#test"])).toThrow("no execution result")
  expect(() => readSummary(summary(task("--force")), ["--force"])).toThrow("invalid Turbo task entry")
  expect(() => readSummary("{}", [])).toThrow("invalid Turbo run output")
}))

it.effect("accepts only a dry-run graph closed over the requested tasks", () => Effect.sync(() => {
  const graph = summary(task("@x/web#build", { dependencies: ["@x/contract#build"] }), task("@x/contract#build"))
  expect(() => readGraph(summary(task("@x/web#build", { dependencies: ["@x/web#build"] })), ["@x/web#build"])).toThrow("cyclic")
  expect(() => readGraph(graph, ["@x/contract#build"])).toThrow("foreign")
  expect(readGraph(graph, ["@x/web#build"]).tasks).toHaveLength(2)
  expect(() => readGraph(summary(task("@x/web#build", { dependencies: ["@x/contract#build"] })), ["@x/web#build"])).toThrow("not closed")
  expect(() => readGraph(summary(task("@x/contract#build")), ["@x/web#build"])).toThrow("not closed")
}))

it("checks the task wire format and collection shapes", () => {
  for (const value of [undefined, null, 1, false]) {
    expect(isTaskId(value)).toBe(false)
    expect(record(value)).toBe(false)
    expect(strings(value)).toBe(false)
  }
  expect(isTaskId("a#test")).toBe(true)
  expect(isTaskId("@a/b#test:x")).toBe(true)
  for (const id of ["", "a", "#test", "a#", "A#test", "a#b#c"]) expect(isTaskId(id)).toBe(false)
  expect(record({})).toBe(true)
  expect(record([])).toBe(false)
  expect(strings([])).toBe(true)
  expect(strings([""])).toBe(true)
  expect(strings(["", 1])).toBe(false)
})
