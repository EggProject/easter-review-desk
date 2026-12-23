import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { partition, runGates, verifyInstalledPlan } from "../../../.github/scripts/check/hosted.ts"
import { checks } from "../../../.github/scripts/config.ts"
import { tempFolder } from "../src/effect/temp-folder.ts"

const build = "@easter-review-desk/web#build"
const test = "@easter-review-desk/test-kit#test"
const lint = "@easter-review-desk/web#lint"
const files = [
  { owner: test, file: "packages/test-kit/ci/hosted.test.ts", reasons: ["changes"] },
  { owner: checks.affected, file: "packages/test-kit/ci/affected/files.test.ts", reasons: ["changes"] },
]
const selection = { tasks: [build, test, lint], checks: [checks.affected], files }

it.effect("matches the complete installation plan and browser matrix against the selected groups", () => Effect.sync(() => {
  const plan = "install true\ncheck " + checks.quality
  const empty = { include: [] }
  const matrix = { include: [{ id: 1, suites: "ci-browser-smoke", prerequisites: build }] }
  for (const groups of [empty, matrix]) {
    expect(verifyInstalledPlan(plan, JSON.stringify(groups), groups)).toEqual({ install: true, checks: [checks.quality] })
  }
  for (const invalid of ["", "install false", "install yes", "install true\ncheck unknown", plan + "\ncheck " + checks.quality]) {
    expect(() => verifyInstalledPlan(invalid, JSON.stringify(matrix), matrix)).toThrow()
  }
  for (const invalid of ["", "{}", JSON.stringify({ include: [{ ...matrix.include[0], id: 2 }] })]) {
    expect(() => verifyInstalledPlan(plan, invalid, matrix)).toThrow()
  }
  expect(() => verifyInstalledPlan(plan, JSON.stringify(empty), matrix)).toThrow("Browser groups differ")
  expect(() => verifyInstalledPlan(plan, JSON.stringify(matrix), empty)).toThrow("Browser groups differ")
}))

it.effect("assigns each task and test file to exactly one runner after the shared build", () => Effect.sync(() => {
  const other = "@easter-review-desk/i18n#test"
  const translation = { owner: other, file: "packages/i18n/test/cli.test.ts", reasons: ["changes"] }
  const tasks = [build, lint, test, other, "@easter-review-desk/contract#lint"]
  const result = partition({ ...selection, tasks, files: [...files, translation] })
  expect(result.build).toEqual({ tasks: [build], checks: [], files: [] })
  expect(result.groups).toEqual([
    { tasks: [lint, "@easter-review-desk/contract#lint"], checks: [], files: [] },
    { tasks: [test], checks: [], files: [files[0]] },
    { tasks: [other], checks: [], files: [translation] },
    { tasks: [], checks: [checks.affected], files: [files[1]] },
  ])
  expect(partition({ tasks: [], checks: [], files: [] }).groups).toEqual([])
}))

function writeSummary(root: string, name: string, ids: string[]) {
  const runs = join(root, ".turbo/runs")
  mkdirSync(runs, { recursive: true })
  const tasks = ids.map(taskId => ({
    taskId, hash: "0123456789abcdef", directory: "packages/test-kit", outputs: [], dependencies: [],
    execution: { exitCode: 0 }, cache: { status: "MISS" },
  }))
  writeFileSync(join(runs, name + ".json"), JSON.stringify({ tasks, turboVersion: "2" }))
}

function report(root: string, configs: string, file: string) {
  const config = readFileSync(join(configs, "test-kit.mjs"), "utf8")
  const output = /"json":"([^"]+)"/u.exec(config)?.[1]
  if (!output) throw new Error("Missing Vitest report path")
  expect(config).toContain(JSON.stringify([file.slice("packages/test-kit/".length)]))
  const result = { name: join(root, file), status: "passed", assertionResults: [{ status: "passed" }] }
  writeFileSync(output, JSON.stringify({ success: true, testResults: [result] }))
}

it.effect("runs just the selected build, package tasks and planner with separate Vitest inputs", () =>
  Effect.gen(function* () {
    const root = realpathSync(yield* tempFolder)
    const calls: string[][] = []
    let folder = ""
    runGates(root, selection, (command, args, configs) => {
      folder = configs
      calls.push([command, ...args])
      if (calls.length === 1) writeSummary(root, "build", [build])
      else if (calls.length === 2) {
        writeSummary(root, "packages", [test, lint])
        report(root, configs, "packages/test-kit/ci/hosted.test.ts")
      } else report(root, configs, "packages/test-kit/ci/affected/files.test.ts")
    })
    expect(calls).toEqual([
      ["bunx", "turbo", "run", build, "--only", "--cache=local:w", "--summarize"],
      ["bunx", "turbo", "run", test, lint, "--only", "--cache=local:w", "--summarize"],
      ["bun", "run", ".github/scripts/check/run.ts", "ci-affected"],
    ])
    expect(existsSync(folder)).toBe(false)
  }))

it.effect.each(["missing", "extra", "wrong task"])("rejects a %s Turbo result and removes temporary settings", problem =>
  Effect.gen(function* () {
    const root = realpathSync(yield* tempFolder)
    let folder = ""
    expect(() => { runGates(root, selection, (_command, _args, configs) => {
      folder = configs
      if (problem === "missing") return
      writeSummary(root, "build", problem === "extra" ? [build] : [lint])
      if (problem === "extra") writeSummary(root, "duplicate", [build])
    }); }).toThrow(problem === "wrong task" ? "differs from the plan" : "Expected one new Turbo summary")
    expect(folder).not.toBe("")
    expect(existsSync(folder)).toBe(false)
  }))

it.effect("does not execute empty plans or accept missing Vitest results", () => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  const unexpected = () => { throw new Error("Unexpected execution") }
  runGates(root, { tasks: [], checks: [], files: [] }, unexpected)
  expect(() => { runGates(root, { tasks: [test], checks: [], files: files.slice(0, 1) }, () => {
    writeSummary(root, "test", [test])
  }); }).toThrow(/ENOENT/u)
}))
