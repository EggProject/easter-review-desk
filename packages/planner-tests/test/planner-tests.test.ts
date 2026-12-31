import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { join } from "node:path"
import { readFileSync } from "node:fs"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { checks, ci, decodeDiscovery, planner, plannerTest, testIncludes } from "../../../.github/scripts/config.ts"
import { readSelection } from "../../../.github/scripts/commits/local-ci-plan.ts"
import { prepareTests } from "../../../.github/scripts/affected/vitest-plan.ts"
import { workspaceRoot } from "../src/planner-tests.ts"

const plannerFile = "packages/planner-tests/test/files.test.ts"
const kitFile = "packages/test-kit/ci/hosted.test.ts"

it.effect("owns the planner files once and still reads the previous discovery configuration", () => Effect.sync(() => {
  expect(readFileSync(join(workspaceRoot, "package.json"), "utf8")).toContain(ci.root.plannerTests)
  expect(plannerTest(plannerFile)).toBe(true)
  expect(plannerTest(kitFile)).toBe(false)
  expect(testIncludes(ci.root.plannerTests)).toEqual(["test/**/*.{test,spec}.?(c|m)[jt]s?(x)"])
  const discovery = { ...planner.discovery, affected: "ci/affected" }
  expect(decodeDiscovery(JSON.stringify({ planner: { discovery } }))).toEqual(discovery)
  const entry = { file: plannerFile, reasons: [plannerFile] }
  const parse = (owner: string) => readSelection("selection " + JSON.stringify({
    base: "base", head: "head", files: [{ ...entry, owner }],
  }) + "\ncheck ci-affected", [checks.affected], "base", "head")
  expect(parse(checks.affected).tasks).toEqual([])
  expect(() => parse("@easter-review-desk/planner-tests#test")).toThrow("Invalid test selection entry")
  expect(() => parse("@easter-review-desk/test-kit#test")).toThrow("Invalid test selection entry")
}))

it.effect("keeps the planner and package reports in separate directories", () => Effect.gen(function* () {
  const root = yield* tempFolder
  const configs = join(root, "selection")
  const plannerRun = prepareTests(root, configs, [plannerFile])
  const kitRun = prepareTests(root, configs, [kitFile])
  expect(plannerRun.runs).toEqual([{ files: [plannerFile], output: join(root, ci.root.plannerTests, ".turbo/vitest-report.json") }])
  expect(kitRun.runs).toEqual([{ files: [kitFile], output: join(root, ci.root.testKit, ".turbo/vitest-report.json") }])
  expect(readFileSync(join(configs, "planner-tests.mjs"), "utf8")).toContain('"include":["test/files.test.ts"]')
  expect(readFileSync(join(configs, "test-kit.mjs"), "utf8")).toContain('"include":["ci/hosted.test.ts"]')
  expect(() => prepareTests(root, configs, [kitFile, plannerFile])).toThrow("Invalid test owner")
}))
