import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"
import { vi } from "vitest"
import { isTurboRootInput } from "../../../.github/scripts/affected/turbo-inputs.ts"
import { isDatabaseSettings, prepareTests, testEnvironment } from "../../../.github/scripts/affected/vitest-plan.ts"
import { cacheLists, partition, reportRoot, runGates, verifyInstalledPlan } from "../../../.github/scripts/check/hosted.ts"
import { shareResults, shareableGroups } from "../../../.github/scripts/check/share-results.ts"
import { isTaskEntry, readEntries, uncheckedReaders, uncoveredFiles, undeclaredFiles } from "../../../.github/scripts/check/task-inputs.ts"
import { record, strings } from "../../../.github/scripts/commits/local-ci-plan.ts"
import { checks, planner } from "../../../.github/scripts/config.ts"
import declared from "../../../.github/scripts/test-inputs.json" with { type: "json" }
import manifest from "../../../package.json" with { type: "json" }
import turbo from "../../../turbo.json" with { type: "json" }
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

function writeSummary(root: string, name: string, ids: string[], status = "MISS", source?: string) {
  const runs = join(root, ".turbo/runs")
  mkdirSync(runs, { recursive: true })
  const tasks = ids.map(taskId => ({
    taskId, hash: "0123456789abcdef", directory: "packages/test-kit", outputs: [], dependencies: [], inputs: {},
    execution: { exitCode: 0 }, cache: { status, source },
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
    const selections: (string | undefined)[] = []
    const overrides: string[][] = []
    runGates(root, selection, (command, args, environment) => {
      overrides.push(Object.entries(environment).filter(([name]) => name.startsWith("TURBO_"))
        .map(([name, value]) => name + "=" + value).sort())
      const configs = String(environment.REVIEW_DESK_TEST_CONFIGS)
      folder = configs
      selections.push(environment.REVIEW_DESK_TEST_SELECTION)
      calls.push([command, ...args])
      if (calls.length === 1) writeSummary(root, "build", [build])
      else if (calls.length === 2) {
        writeSummary(root, "packages", [test, lint])
        report(root, configs, "packages/test-kit/ci/hosted.test.ts")
      } else report(root, configs, "packages/test-kit/ci/affected/files.test.ts")
    })
    expect(calls).toEqual([
      ["bunx", "turbo", "run", build, "--summarize"],
      ["bunx", "turbo", "run", test, lint, "--summarize"],
      ["bun", "run", ".github/scripts/check/run.ts", "ci-affected"],
    ])
    // The root checks run no Turbo task of the selection, and their processes get no access to the remote cache.
    expect(overrides).toEqual([[], [], ["TURBO_API=", "TURBO_REMOTE_CACHE_SIGNATURE_KEY=", "TURBO_TEAM=", "TURBO_TOKEN="]])
    expect(selections.every(digest => /^[0-9a-f]{64}$/u.test(String(digest)))).toBe(true)
    expect(new Set(selections).size).toBe(3)
    expect(existsSync(folder)).toBe(false)
  }))

// A push to main saves the listed new entries, so a result that only the remote cache holds has to be one of them.
it.effect.each([
  { status: "MISS", source: undefined, saved: true },
  { status: "HIT", source: "REMOTE", saved: true },
  { status: "HIT", source: "LOCAL", saved: false },
])("lists a $status result of source $source as new: $saved", ({ status, source, saved }) => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  mkdirSync(join(root, ".turbo/cache"), { recursive: true })
  writeFileSync(join(root, ".turbo/cache/0123456789abcdef.tar.zst"), "")
  runGates(root, { tasks: [build], checks: [], files: [] }, () => { writeSummary(root, "build", [build], status, source) })
  const listed = (list: string) => readFileSync(join(root, list), "utf8")
  expect(listed(cacheLists.used)).toBe(".turbo/cache/0123456789abcdef.tar.zst\n")
  expect(listed(cacheLists.created)).toBe(saved ? ".turbo/cache/0123456789abcdef.tar.zst\n" : "")
}))

it.effect.each(["missing", "extra", "wrong task"])("rejects a %s Turbo result and removes temporary settings", problem =>
  Effect.gen(function* () {
    const root = realpathSync(yield* tempFolder)
    let folder = ""
    expect(() => { runGates(root, selection, (_command, _args, environment) => {
      folder = String(environment.REVIEW_DESK_TEST_CONFIGS)
      if (problem === "missing") return
      writeSummary(root, "build", problem === "extra" ? [build] : [lint])
      if (problem === "extra") writeSummary(root, "duplicate", [build])
    }); }).toThrow(problem === "wrong task" ? "not closed over the requested tasks" : "Expected one new Turbo summary")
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

it.effect("removes the report of an earlier run and never accepts it for a run that wrote none", () => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  writeFileSync(join(root, "turbo.json"), JSON.stringify({ tasks: {} }))
  const selected = { tasks: [test], checks: [], files: files.slice(0, 1).map(item => ({ ...item, reasons: ["packages/test-kit/changes"] })) }
  runGates(root, selected, (_command, _args, environment) => {
    writeSummary(root, "first", [test])
    report(root, String(environment.REVIEW_DESK_TEST_CONFIGS), "packages/test-kit/ci/hosted.test.ts")
  })
  expect(() => { runGates(root, selected, () => { writeSummary(root, "second", [test], "HIT") }) }).toThrow(/ENOENT.*vitest-report/u)
}))

const database = { variable: "EXAMPLE_DATABASE", pglite: "pglite", sqliteOnly: ["test/runtime/**"] }

function example(root: string, settings?: object) {
  mkdirSync(join(root, "apps/example"), { recursive: true })
  if (settings) writeFileSync(join(root, "apps/example/config.json"), JSON.stringify(settings))
  return ["apps/example/test/store.test.ts", "apps/example/test/runtime/entry.test.ts"]
}

it.effect("keeps one report for each database a package tests", () => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  const configs = join(root, "configs")
  const both = example(root, { tests: { database } })
  const { runs } = prepareTests(root, configs, both)
  const folder = join(root, "apps/example/.turbo")
  const [plain, pglite] = [join(folder, "vitest-report.json"), join(folder, "vitest-report-pglite.json")]
  expect(runs).toEqual([{ output: plain, files: both }, { output: pglite, files: both.slice(0, 1) }])
  const outputs = turbo.tasks["@easter-review-desk/server#test"].outputs
  expect(outputs).toEqual([".turbo/vitest-report*.json"])

  const generated: unknown = yield* Effect.promise(() => import(pathToFileURL(join(configs, "example.mjs")).href))
  if (!record(generated) || typeof generated.default !== "function") throw new Error("Missing generated settings")
  const settings = generated.default
  const reportPath = () => Effect.promise(async () => {
    const value: unknown = await Reflect.apply(settings, undefined, [{}])
    return record(value) && record(value.test) && record(value.test.outputFile) ? value.test.outputFile.json : undefined
  })
  yield* Effect.addFinalizer(() => Effect.sync(() => { vi.unstubAllEnvs() }))
  vi.stubEnv(database.variable, "")
  expect(yield* reportPath()).toBe(plain)
  vi.stubEnv(database.variable, database.pglite)
  expect(yield* reportPath()).toBe(pglite)
  // A selection that the first database skips has no report to require.
  expect(prepareTests(root, configs, both.slice(1)).runs).toEqual([{ output: plain, files: both.slice(1) }])
}))

it.effect("gives the same key to the same files in every checkout, and another one to every other selection", () => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  const both = example(root)
  const key = (configs: string, selected: string[], checkout = root) =>
    testEnvironment(configs, [prepareTests(checkout, join(root, configs), selected)]).REVIEW_DESK_TEST_SELECTION
  const first = key("first", both)
  expect(key("second", [...both].reverse())).toBe(first)
  expect(key("first", both.slice(0, 1))).not.toBe(first)
  expect(key("first", both, join(root, "elsewhere"))).toBe(first)
}))

it.effect("finds the checkout of a report only through a planned file", () => Effect.sync(() => {
  const planned = ["packages/beta/test/one.test.ts", "packages/beta/test/two.test.ts"]
  const named = (name: unknown) => ({ testResults: [{ name }] })
  expect(reportRoot(named("/other/checkout/packages/beta/test/two.test.ts"), planned)).toBe("/other/checkout")
  for (const invalid of [undefined, null, {}, { testResults: [] }, { testResults: [null] }, named(1), named("/other/packages/beta/test/three.test.ts"),
    named("packages/beta/test/one.test.ts")]) {
    expect(() => reportRoot(invalid, planned), JSON.stringify(invalid)).toThrow("names no planned file")
  }
}))

it.effect("shares each cached task in the groups of GitHub and no root check", () => Effect.sync(() => {
  const uncached = "@easter-review-desk/deploy#build"
  const selected = { ...selection, tasks: [build, uncached, test, lint] }
  const graph = { tasks: { [uncached]: { cache: false }, [test]: { inputs: [] } } }
  expect(shareableGroups(selected, graph)).toEqual([
    { tasks: [build], checks: [], files: [] },
    { tasks: [test], checks: [], files: [files[0]] },
    { tasks: [lint], checks: [], files: [] },
  ])
  for (const invalid of [undefined, null, {}, { tasks: [] }]) expect(() => shareableGroups(selected, invalid)).toThrow("has no task list")
}))

const remoteSettings = { TURBO_API: "http://cache.invalid", TURBO_TEAM: "team", TURBO_TOKEN: "token", TURBO_REMOTE_CACHE_SIGNATURE_KEY: "key" }

function buildMachine(root: string, versions: { node?: string; bun?: string; status?: string; install?: boolean } = {}) {
  writeFileSync(join(root, planner.manifest), JSON.stringify({ engines: { node: "1.0.0" }, packageManager: "bun@2.0.0" }))
  writeFileSync(join(root, planner.graph), JSON.stringify({ tasks: {} }))
  const calls: string[] = []
  const read = (command: string, ...args: string[]) => {
    if (args[0] === "--version") return command === "node" ? versions.node ?? "v1.0.0" : versions.bun ?? "2.0.0"
    if (command === "git") return args[0] === "status" ? versions.status ?? "" : args[0] === "merge-base" ? "base" : "head"
    calls.push(args.includes(planner.planFlag) ? "plan" : "selection")
    if (args.includes(planner.planFlag)) return "install " + String(versions.install ?? true)
    return 'selection {"base":"base","head":"head","files":[]}'
  }
  const run = (command: string, args: string[]) => {
    calls.push([command, ...args].join(" "))
    // The inputs check must see only the summaries of this run.
    if (args.at(-1)?.endsWith("task-inputs.ts")) calls.push("old summaries " + String(existsSync(join(root, ".turbo/runs/old.json"))))
  }
  writeSummary(root, "old", [lint])
  return { calls, read, run }
}

it.effect("installs from the lockfile before the selection and checks only the summaries of its own run", () => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  const { calls, read, run } = buildMachine(root)
  shareResults(root, remoteSettings, read, run)
  expect(calls).toEqual(["plan", "bun install --frozen-lockfile", "selection", "bun run .github/scripts/check/task-inputs.ts", "old summaries false"])
}))

it.effect("installs and runs nothing when the change needs no installation", () => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  const { calls, read, run } = buildMachine(root, { install: false })
  shareResults(root, remoteSettings, read, run)
  expect(calls).toEqual(["plan"])
}))

it.effect.each([
  { problem: "another Node", versions: { node: "v1.0.1" }, settings: remoteSettings, message: "Node 1.0.0" },
  { problem: "another Bun", versions: { bun: "2.0.1" }, settings: remoteSettings, message: "Bun 2.0.0" },
  { problem: "a dirty tree", versions: { status: " M file" }, settings: remoteSettings, message: "Commit the changes" },
  ...Object.keys(remoteSettings).map(name => ({ problem: "no " + name, versions: {}, settings: { ...remoteSettings, [name]: "" }, message: name })),
])("shares nothing with $problem", ({ versions, settings, message }) => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  const { calls, read, run } = buildMachine(root, versions)
  expect(() => { shareResults(root, settings, read, run) }).toThrow(message)
  expect(calls).toEqual([])
}))

it.effect("recognizes only complete database settings", () => Effect.sync(() => {
  expect(isDatabaseSettings({ tests: { database } })).toBe(true)
  for (const value of [undefined, null, 1, "a", {}, { tests: null }, { tests: 1 }, { tests: {} }, { tests: { database: null } },
    ...["variable", "pglite", "sqliteOnly"].flatMap(name => [undefined, "", 1, [1]].map(field =>
      ({ tests: { database: { ...database, [name]: field } } })))]) {
    expect(isDatabaseSettings(value), JSON.stringify(value)).toBe(false)
  }
}))

const vite = `import { appendFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
const { default: settings } = await import(join(process.env.REVIEW_DESK_TEST_CONFIGS, "beta.mjs"))
const { test } = await settings({})
appendFileSync("../../executions.log", "beta#test\\n")
writeFileSync(test.outputFile.json, JSON.stringify({ success: true, testResults: test.include.map(file =>
  ({ name: join(process.cwd(), file), status: "passed", assertionResults: [{ status: "passed" }] })) }))
`

// The packages are invented, the task definitions are the real ones.
function turboWorkspace(root: string) {
  const { build: builds, lint: lints, typecheck, test: tests } = turbo.tasks
  const note = (id: string) => `echo '${id}' >> ../../executions.log`
  const write = (path: string, contents: unknown) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), typeof contents === "string" ? contents : JSON.stringify(contents))
  }
  write(".gitignore", "node_modules/\n.turbo/\ndist/\nexecutions.log\n")
  write("executions.log", "")
  write("package.json", { name: "example", private: true, packageManager: "bun@1.4.5", workspaces: ["packages/*"] })
  write("turbo.json", { tasks: { build: { ...builds, outputs: ["dist/**"] }, lint: lints, typecheck, test: tests } })
  write("packages/alpha/package.json", { name: "alpha", version: "1.0.0",
    scripts: { build: "mkdir -p dist && cp source.txt dist/ && " + note("alpha#build") } })
  write("packages/alpha/source.txt", "one")
  write("packages/beta/package.json", { name: "beta", version: "1.0.0", dependencies: { alpha: "workspace:*" }, scripts: {
    build: "mkdir -p dist && cp source.txt dist/ && " + note("beta#build"),
    lint: note("beta#lint"), typecheck: note("beta#typecheck"), test: "node test.mjs" } })
  write("packages/beta/source.txt", "one")
  write("packages/beta/test.mjs", vite)
  execFileSync("git", ["init", "--quiet"], { cwd: root })
  const binary = join(import.meta.dirname, "../../../node_modules/.bin/turbo")
  return {
    write,
    execute: (selected: Parameters<typeof runGates>[1]) => {
      writeFileSync(join(root, "executions.log"), "")
      runGates(root, selected, (_command, args, environment) => {
        execFileSync(binary, args.slice(1), { cwd: root, stdio: "pipe",
          env: { PATH: process.env.PATH, HOME: root, TURBO_TELEMETRY_DISABLED: "1", CI: "true", ...environment } })
      })
      return readFileSync(join(root, "executions.log"), "utf8").split("\n").filter(Boolean).sort()
    },
  }
}

it.effect("takes unchanged results from the Turbo cache and runs a task again when an input, a dependency or the test files change", () =>
  Effect.gen(function* () {
    const root = realpathSync(yield* tempFolder)
    const { execute, write } = turboWorkspace(root)
    const beta = (name: string) => ({ owner: "beta#test", file: `packages/beta/test/${name}.test.ts`, reasons: ["packages/beta/source.txt"] })
    const all = { tasks: ["alpha#build", "beta#build", "beta#lint", "beta#typecheck", "beta#test"], checks: [], files: [beta("one"), beta("two")] }
    const outputs = ["packages/alpha/dist", "packages/beta/dist", "packages/beta/.turbo"]
    const entries = (list: string) => new Set(readFileSync(join(root, list), "utf8").split("\n").filter(Boolean))

    expect(execute(all)).toEqual([...all.tasks].sort())
    expect(entries(cacheLists.created)).toEqual(new Set(readdirSync(join(root, ".turbo/cache")).map(name => ".turbo/cache/" + name)))
    for (const list of Object.values(cacheLists)) rmSync(join(root, list))
    for (const output of outputs) rmSync(join(root, output), { recursive: true })
    expect(execute(all)).toEqual([])
    expect(outputs.every(output => existsSync(join(root, output)))).toBe(true)
    expect(entries(cacheLists.created)).toEqual(new Set())
    expect(entries(cacheLists.used).size).toBeGreaterThan(0)

    write("packages/beta/source.txt", "two")
    expect(execute(all)).toEqual(["beta#build", "beta#lint", "beta#test", "beta#typecheck"])
    write("packages/alpha/source.txt", "two")
    expect(execute({ ...all, tasks: ["beta#test"] })).toEqual(["alpha#build", "beta#test"])
    expect(execute({ ...all, tasks: ["beta#test"], files: [beta("one")] })).toEqual(["beta#test"])
    expect(execute({ ...all, tasks: ["beta#test"], files: [beta("two"), beta("one")] })).toEqual([])

    // The cache still holds this result, and the changed file is not part of its key.
    write("docs/sample.json", "{}")
    write("bun.lock", "")
    const reasons = ["packages/alpha/source.txt", "packages/beta/source.txt", "packages/beta/deleted.txt", "packages/alpha/deleted.txt", "bun.lock",
      "docs/sample.json"]
    const changed = { ...all, tasks: ["beta#test"], files: [{ ...beta("one"), reasons }, beta("two")] }
    expect(() => execute(changed)).toThrow("Add to the inputs of beta#test in turbo.json: docs/sample.json")
    expect(execute({ ...changed, files: [{ ...beta("one"), reasons: reasons.slice(0, 5) }, beta("two")] })).toEqual([])

    // The cached result may come from a run that still read the deleted file, and no pattern puts the file into the key.
    const deleted = [{ ...beta("one"), reasons: ["docs/deleted.json"] }]
    expect(() => execute({ ...changed, files: [...deleted, beta("two")] })).toThrow("Add to the inputs of beta#test in turbo.json: docs/deleted.json")
    expect(execute({ ...changed, files: [...deleted, beta("three")] })).toEqual(["beta#test"])
  }))

// Turbo puts only the installed packages of the own package and of the dependencies of a task into its key.
it.effect("names the lockfile in each cached task that reads another package and takes no key from a dependency", () => Effect.sync(() => {
  const shared = "$TURBO_ROOT$/"
  const parents = [...new Set(manifest.workspaces.map(folder => dirname(folder) + "/"))]
  const definitions: Record<string, unknown> = turbo.tasks
  const forgotten = Object.entries(definitions).filter(([, task]) => {
    if (!record(task) || task.cache === false || !strings(task.inputs) || (strings(task.dependsOn) && task.dependsOn.length > 0)) return false
    const inputs = task.inputs.filter(input => input.startsWith(shared)).map(input => input.slice(shared.length))
    return inputs.some(input => parents.some(parent => input.startsWith(parent) || input.startsWith("{" + parent))) &&
      !isTurboRootInput(planner.lockfile, inputs)
  })
  expect(forgotten.map(([id]) => id)).toEqual([])
}))

// The planner counts a file that a served fixture reads for each test that reads the fixture.
it.effect("names the sample video of the served media fixture in the inputs of the test kit", () => Effect.sync(() => {
  const inputs = turbo.tasks["@easter-review-desk/test-kit#test"].inputs.map(input => input.slice("$TURBO_ROOT$/".length))
  expect(declared["apps/server/test/http/media/fixtures.ts"].filter(path => !isTurboRootInput(path, inputs))).toEqual([])
}))

const entry = (taskId: string, inputs: string[], dependencies: string[] = [], status = "MISS") => ({
  taskId, directory: "apps/" + String(taskId.split("#")[0]), dependencies, cache: { status },
  inputs: Object.fromEntries(inputs.map(input => [input, "0123456789abcdef"])),
})

it.effect("reports each file that a task reads outside its inputs and those of its dependencies", () => Effect.sync(() => {
  const app = entry("app#lint", ["package.json", "../../tsconfig.json"], ["lib#build"])
  const tasks = [app, entry("lib#build", ["source.ts"]), entry("app#typecheck", ["source.ts"])]
  const read = ["tsconfig.json", "apps/app/source.ts", "apps/lib/source.ts", "apps/app/source.ts"]
  expect(uncoveredFiles(tasks, app, read)).toEqual(["apps/app/source.ts"])
  const complete = entry("app#lint", ["source.ts", "../../tsconfig.json"], ["lib#build"])
  expect(uncoveredFiles([complete, ...tasks.slice(1)], complete, read)).toEqual([])
  expect(() => uncoveredFiles([app], app, read)).toThrow("Missing Turbo dependency lib#build")
}))

it.effect("finds a deleted file only in the patterns of a task and of its dependencies", () => Effect.sync(() => {
  const graph = { tasks: {
    build: { inputs: ["$TURBO_DEFAULT$", "!**/*.test.ts", "$TURBO_ROOT$/docs/{guide,notes}/**", "!$TURBO_ROOT$/docs/notes/draft/**"] },
    "app#test": { inputs: ["source/**", "$TURBO_ROOT$/settings.json"] },
    lint: {},
    typecheck: { inputs: [] },
  } }
  const tasks = [entry("app#test", [], ["lib#build"]), entry("lib#build", []), entry("app#lint", []), entry("app#typecheck", []), entry("app#other", [])]
  const [reader, dependency, ...whole] = tasks
  if (!reader || !dependency) throw new Error("Missing task")
  const named = ["apps/app/source/deep/one.ts", "settings.json", "apps/lib/two.ts", "docs/guide/three.md", "docs/notes/four.md"]
  const others = ["apps/app/five.ts", "apps/app/sources/six.ts", "apps/lib/seven.test.ts", "docs/notes/draft/eight.md", "docs/nine.md", "other.json"]
  expect(undeclaredFiles(graph, tasks, reader, [...others, ...named, ...named].reverse())).toEqual([...others].sort())
  expect(undeclaredFiles(graph, tasks, dependency, ["apps/lib/two.ts", "settings.json"])).toEqual(["settings.json"])
  for (const task of whole) expect(undeclaredFiles(graph, tasks, task, ["apps/app/five.ts", "apps/lib/two.ts"])).toEqual(["apps/lib/two.ts"])
  expect(() => undeclaredFiles(graph, [reader], reader, named)).toThrow("Missing Turbo dependency lib#build")
}))

it.effect("checks the executed readers and the results of a build machine, and trusts the other cached results", () => Effect.sync(() => {
  const cached = entry("app#typecheck", [], [], "HIT")
  const local = { ...cached, cache: { status: "HIT", source: "LOCAL" } }
  const remote = { ...cached, cache: { status: "HIT", source: "REMOTE" } }
  const run = ["app#lint", "app#typecheck", "app#test", "app#build"].map(id => entry(id, []))
  expect(uncheckedReaders([...run, cached, local, remote])).toEqual([...run.slice(0, 2), remote])
  expect(readEntries(JSON.stringify({ tasks: run }))).toEqual(run)
  for (const summary of ["null", "[]", "{}", '{"tasks":1}', '{"tasks":[{}]}']) expect(() => readEntries(summary)).toThrow("Invalid Turbo summary")
  expect(isTaskEntry(cached)).toBe(true)
  for (const value of [undefined, null, 1, "a", [], ...Object.keys(cached).flatMap(name => [undefined, null, 1].map(field => ({ ...cached, [name]: field })))]) {
    expect(isTaskEntry(value)).toBe(false)
  }
}))
