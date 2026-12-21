import { expect, it } from "@effect/vitest"
import { command, count, delay, fixed, list, matches, object, positive, prototypeStep } from "../../../../_github/scripts/config.ts"
import { isRootCheckId, rootCheckIds } from "../../../../_github/scripts/affected/root-checks.ts"
import { isWorkspaceName } from "../../../../_github/scripts/affected/select.ts"
import { isInputPath } from "../../../../_github/scripts/affected/test-files.ts"
import { isTaskConfig, isTurboConfig } from "../../../../_github/scripts/affected/turbo-inputs.ts"
import { isDryRun, isDryRunTask } from "../../../../_github/scripts/affected/turbo-tasks.ts"
import { isStringEntry } from "./fixture.ts"

it("filters workspace and fixture entries and validates input paths", () => {
  for (const id of rootCheckIds) expect(isRootCheckId(id)).toBe(true)
  expect(isRootCheckId("")).toBe(false)
  expect(isWorkspaceName("")).toBe(true)
  expect(isInputPath("a/file.ts")).toBe(true)
  expect(isInputPath("")).toBe(false)
  expect(isInputPath("a/../file.ts")).toBe(false)
  expect(isStringEntry(["key", ""])).toBe(true)
  for (const value of [null, undefined, 1, {}]) {
    expect(isWorkspaceName(value)).toBe(false)
    expect(isInputPath(value)).toBe(false)
    expect(isStringEntry(["key", value])).toBe(false)
  }
})

it("validates optional task inputs and global dependencies independently", () => {
  for (const value of [null, undefined, 1, [], { inputs: 1 }, { inputs: [1] }]) expect(isTaskConfig(value)).toBe(false)
  for (const value of [{}, { inputs: undefined }, { inputs: [] }, { inputs: ["a"] }]) expect(isTaskConfig(value)).toBe(true)
  for (const value of [null, undefined, 1, {}, { tasks: null }, { tasks: 1 }, { tasks: [] },
    { tasks: { a: 1 } }, { tasks: {}, globalDependencies: 1 }, { tasks: {}, globalDependencies: [0] },
  ]) expect(isTurboConfig(value)).toBe(false)
  expect(isTurboConfig({ tasks: {} })).toBe(true)
  expect(isTurboConfig({ tasks: { a: {} }, globalDependencies: ["a"] })).toBe(true)
})

it("checks dry run task identifiers and dependencies", () => {
  const task = { taskId: "a#test", dependencies: ["a#build"] }
  expect(isDryRunTask(task)).toBe(true)
  expect(isDryRun({ tasks: [task] })).toBe(true)
  expect(isDryRun({ tasks: [] })).toBe(true)
  for (const value of [null, undefined, 1, {}, { dependencies: [] }, { taskId: "a#test" },
    { ...task, taskId: 1 }, { ...task, taskId: "a" }, { ...task, dependencies: 1 }, { ...task, dependencies: [1] },
  ]) expect(isDryRunTask(value)).toBe(false)
  for (const value of [null, undefined, false, {}, { tasks: 1 }, { tasks: [{}] }]) expect(isDryRun(value)).toBe(false)
})

it("applies configuration shape, list, pattern and fixed value checks", () => {
  for (const value of [null, undefined, false, []]) expect(object({ n: positive })(value)).toBe(false)
  expect(object({ n: positive })({ n: 1 })).toBe(true)
  for (const value of [{}, { n: "" }, { n: 1, other: 2 }]) expect(object({ n: positive })(value)).toBe(false)
  for (const value of [undefined, null, 1, [], [1, 0]]) expect(list(positive)(value)).toBe(false)
  expect(list(positive)([1])).toBe(true)
  expect(matches(/^a$/)("a")).toBe(true)
  for (const value of [null, undefined, 1, "b"]) {
    expect(matches(/^a$/)(value)).toBe(false)
    expect(fixed("a")(value)).toBe(false)
  }
  expect(fixed("a")("a")).toBe(true)
  expect(fixed(["a"])(["a"])).toBe(true)
  expect(fixed(["a"])(["b"])).toBe(false)
})

it("bounds counts and delays and checks executable and script names", () => {
  for (const value of [null, undefined, "1", -1, 0.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(positive(value)).toBe(false)
    expect(delay(value)).toBe(false)
    expect(count(value)).toBe(false)
  }
  expect(positive(0)).toBe(false)
  expect(positive(1)).toBe(true)
  expect(delay(0)).toBe(false)
  expect(count(0)).toBe(true)
  expect(delay(2 ** 31 - 1)).toBe(true)
  expect(count(2 ** 31 - 1)).toBe(true)
  expect(delay(2 ** 31)).toBe(false)
  expect(count(2 ** 31)).toBe(false)
  for (const value of [null, undefined, 1, [], [1], ["A"], ["test", "!"]]) {
    expect(command(value)).toBe(false)
    expect(prototypeStep(value)).toBe(false)
  }
  expect(command(["test", "a"])).toBe(true)
  expect(prototypeStep(["test"])).toBe(true)
  expect(prototypeStep(["run", "a:b"])).toBe(true)
  expect(prototypeStep(["run"])).toBe(false)
  expect(prototypeStep(["run", "1"])).toBe(false)
})
