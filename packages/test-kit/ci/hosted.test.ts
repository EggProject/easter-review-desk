import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"
import { browserFiles } from "../../../.github/scripts/affected/hosted-browser.ts"
import { isTurboRootInput } from "../../../.github/scripts/affected/turbo-inputs.ts"
import { prepareTests, testEnvironment } from "../../../.github/scripts/affected/vitest-plan.ts"
import { rootCheckIds, rootTask } from "../../../.github/scripts/affected/root-checks.ts"
import { cachedTasks, cacheLists, partition, remainingSuites, reportRoot, runGates, verifyInstalledPlan } from "../../../.github/scripts/check/hosted.ts"
import { shareBrowsers, shareResults, shareableGroups } from "../../../.github/scripts/check/share-results.ts"
import { checkReaderInputs, isTaskEntry, readEntries, uncheckedReaders, uncoveredFiles, undeclaredFiles } from "../../../.github/scripts/check/task-inputs.ts"
import { record, strings } from "../../../.github/scripts/commits/local-ci-plan.ts"
import { checks, planner } from "../../../.github/scripts/config.ts"
import declared from "../../../.github/scripts/test-inputs.json" with { type: "json" }
import manifest from "../../../package.json" with { type: "json" }
import turbo from "../../../turbo.json" with { type: "json" }
import { browserReport, ownReport } from "../../../scripts/browser/shared-results.ts"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

const build = "@easter-review-desk/web#build"
const test = "@easter-review-desk/test-kit#test"
const lint = "@easter-review-desk/web#lint"
const files = [
  { owner: test, file: "packages/test-kit/ci/hosted.test.ts", reasons: ["changes"] },
  { owner: checks.affected, file: "packages/planner-tests/test/files.test.ts", reasons: ["changes"] },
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

it.effect("fits every package into the hosted verification jobs without splitting a test owner", () => Effect.sync(() => {
  const maximum = planner.maxHostedVerificationGroups
  const owners = Array.from({ length: maximum + 2 }, (_, index) => "@easter-review-desk/package-" + String(index) + "#test")
  const selected = owners.flatMap((owner, index) => Array.from({ length: index === 0 ? 20 : 1 }, (_, file) => ({
    owner, file: "packages/package-" + String(index) + "/test/" + String(file) + ".test.ts", reasons: ["changes"],
  })))
  const typecheck = "@easter-review-desk/web#typecheck"
  const tasks = [build, lint, ...owners, typecheck]
  const input = { ...selection, tasks, files: [...selected, ...files.filter(item => item.owner === checks.affected)] }
  const { groups } = partition(input)
  expect(groups).toHaveLength(maximum)
  expect(groups.flatMap(group => group.tasks).sort()).toEqual([lint, ...owners, typecheck].sort())
  expect(groups.flatMap(group => group.checks)).toEqual([checks.affected])
  expect(groups.flatMap(group => group.files.map(item => item.file)).sort()).toEqual(input.files.map(item => item.file).sort())
  for (const group of groups) {
    const assigned = new Set([...group.tasks, ...group.checks])
    expect(group.files.map(item => item.file).sort()).toEqual(input.files.filter(item => assigned.has(item.owner)).map(item => item.file).sort())
    if (group.checks.length) expect(group.tasks).toEqual([])
    if (group.tasks.some(task => task.endsWith("#test"))) expect(group.tasks.every(task => task.endsWith("#test"))).toBe(true)
  }
  expect(groups.find(group => group.tasks.includes(owners[0] ?? ""))?.tasks).toEqual([owners[0]])
  expect(partition(input).groups).toEqual(groups)
}))

function writeSummary(root: string, name: string, ids: string[], status = "MISS", source?: string) {
  const runs = join(root, ".turbo/runs")
  mkdirSync(runs, { recursive: true })
  const tasks = ids.map(taskId => ({
    taskId, hash: "0123456789abcdef", directory: taskId.startsWith("//#") ? "" : "packages/test-kit",
    outputs: [], dependencies: [], inputs: {},
    execution: { exitCode: 0 }, cache: { status, source },
  }))
  writeFileSync(join(runs, name + ".json"), JSON.stringify({ tasks, turboVersion: "2" }))
}

function report(root: string, configs: string, file: string) {
  const folder = file.split("/")[1]
  if (!folder) throw new Error("Missing test package " + file)
  const config = readFileSync(join(configs, folder + ".mjs"), "utf8")
  const output = /"json":"([^"]+)"/u.exec(config)?.[1]
  if (!output) throw new Error("Missing Vitest report path")
  expect(config).toContain(JSON.stringify([file.split("/").slice(2).join("/")]))
  const result = { name: join(root, file), status: "passed", assertionResults: [{ status: "passed" }] }
  writeFileSync(output, JSON.stringify({ success: true, testResults: [result] }))
}

it.effect.each(["browser-inputs", "browser-harness", "test-fixtures", "planner-tests"])(
  "rejects a cached %s test result that omitted its public entry", name => Effect.gen(function* () {
    const root = realpathSync(yield* tempFolder)
    const folder = `packages/${name}`
    const input = `${folder}/src/${name}.ts`
    const file = `${folder}/test/${name}.test.ts`
    const plannerCheck = name === "planner-tests"
    const owner = plannerCheck ? checks.affected : `@easter-review-desk/${name}#test`
    const task = plannerCheck ? rootTask(checks.affected) : owner
    mkdirSync(dirname(join(root, input)), { recursive: true })
    writeFileSync(join(root, input), "export {}")
    const plan = {
      tasks: plannerCheck ? [] : [owner], checks: plannerCheck ? [checks.affected] : [],
      files: [{ owner, file, reasons: [input] }],
    }
    expect(() => runGates(root, plan, (_command, _args, environment) => {
      writeSummary(root, name, [task], "HIT", "LOCAL")
      report(root, String(environment.REVIEW_DESK_TEST_CONFIGS), file)
    })).toThrow(`Add to the inputs of ${task} in turbo.json: ${input}`)
  }),
)

it.effect("includes deleted planner files in the default inputs of the root task", () => Effect.sync(() => {
  const id = "//#check:ci-affected"
  const task = { ...entry(id, []), directory: "" }
  const graph = { tasks: { [id]: turbo.tasks[id] } }
  expect(undeclaredFiles(graph, [task], task, ["packages/test-kit/ci/affected/files.test.ts"])).toEqual([])
}))

it.effect("runs just the selected build, package tasks and planner with separate Vitest inputs", () =>
  Effect.gen(function* () {
    const root = realpathSync(yield* tempFolder)
    const calls: string[][] = []
    let folder = ""
    const selections: (string | undefined)[] = []
    runGates(root, selection, (command, args, environment) => {
      const configs = String(environment.REVIEW_DESK_TEST_CONFIGS)
      folder = configs
      selections.push(environment.REVIEW_DESK_TEST_SELECTION)
      calls.push([command, ...args])
      if (calls.length === 1) writeSummary(root, "build", [build])
      else if (calls.length === 2) {
        writeSummary(root, "packages", [test, lint])
        report(root, configs, "packages/test-kit/ci/hosted.test.ts")
      } else {
        writeSummary(root, "root", ["//#check:ci-affected"])
        report(root, configs, "packages/planner-tests/test/files.test.ts")
      }
    })
    expect(calls).toEqual([
      ["bunx", "turbo", "run", build, "--summarize"],
      ["bunx", "turbo", "run", test, lint, "--summarize"],
      ["bunx", "turbo", "run", "//#check:ci-affected", "--concurrency=1", "--summarize"],
    ])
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

it.effect("runs every root check as a Turbo task whose key holds the whole checkout", () => Effect.sync(() => {
  const definitions: Record<string, unknown> = turbo.tasks
  const scripts: Record<string, string> = manifest.scripts
  expect(Object.keys(definitions).filter(id => id.startsWith("//#")).sort()).toEqual(rootCheckIds.map(rootTask).sort())
  for (const id of rootCheckIds) {
    expect(definitions[rootTask(id)]).toMatchObject({ inputs: ["$TURBO_DEFAULT$", "$TURBO_ROOT$/package.json"] })
    expect(definitions[rootTask(id)]).not.toHaveProperty("cache")
    expect(scripts["check:" + id]).toBe("bun run .github/scripts/check/run.ts " + id)
  }
}))

const suite = "chrome-driver"
const browserTask = "@easter-review-desk/test-kit#browser:" + suite

function browserResults(root: string, name: string, change: object = {}) {
  const rootDir = "/repo/packages/test-kit/browser"
  const specs = browserFiles([name]).map(file => ({ id: file, ok: true, file, title: "test",
    tests: [{ status: "expected", expectedStatus: "passed", results: [{ status: "passed", retry: 0, errors: [] }] }] }))
  const path = join(root, browserReport(name))
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify({ config: { rootDir, workers: 7, projects: [{ testDir: rootDir, repeatEach: 1, retries: 0 }] }, errors: [],
    stats: { startTime: "2026-01-01T00:00:00Z", expected: specs.length, unexpected: 0, skipped: 0, flaky: 0, ...change }, suites: [{ specs }] }))
}

it.effect.each([
  { result: "a verified result", status: "HIT", write: browserResults, reused: [suite] },
  { result: "no result", status: "MISS", write: browserResults, reused: [] },
  { result: "a result without a report", status: "HIT", write: () => undefined, reused: [] },
  { result: "a skipped test", status: "HIT", write: (root: string, name: string) => { browserResults(root, name, { skipped: 1 }) }, reused: [] },
])("takes over a browser suite only with its verified report: $result", ({ status, write, reused }) => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  mkdirSync(join(root, ".turbo/cache"), { recursive: true })
  writeFileSync(join(root, ".turbo/cache/0123456789abcdef.tar.zst"), "")
  let environment: Record<string, string> = {}
  let calls = 0
  expect(runGates(root, { tasks: [], checks: [], files: [] }, (_command, args, values) => {
    calls++
    environment = values
    expect(args).toEqual(["turbo", "run", browserTask, "--summarize"])
    writeSummary(root, "browser", [browserTask], status, status === "HIT" ? "REMOTE" : undefined)
    write(root, suite)
  }, [suite])).toEqual(reused)
  expect(calls).toBe(1)
  expect(environment).toMatchObject({ REVIEW_DESK_VERIFIED_INSTALL: "linux/amd64", REVIEW_DESK_BROWSER_REUSE: "1" })
  // The empty success of a suite that has not run stays out of the GitHub cache.
  expect(readFileSync(join(root, cacheLists.created), "utf8")).toBe(status === "HIT" ? ".turbo/cache/0123456789abcdef.tar.zst\n" : "")
}))

it.effect("gives every selected suite without a shared result to the browser jobs", () => Effect.sync(() => {
  expect(remainingSuites(["inbox", suite], [])).toEqual(["inbox", suite])
  expect(remainingSuites(["inbox", suite], [suite])).toEqual(["inbox"])
  expect(remainingSuites([suite], [suite])).toEqual([])
  expect(() => remainingSuites([suite], ["inbox"])).toThrow("not selected")
}))

it.effect("keeps the report of a single suite and leaves the report of a job alone", () => Effect.sync(() => {
  expect(ownReport([suite], {})).toBe("/repo/" + browserReport(suite))
  expect(ownReport([suite, "inbox"], {})).toBeUndefined()
  expect(ownReport([], {})).toBeUndefined()
  expect(ownReport([suite], { PLAYWRIGHT_JSON_OUTPUT_FILE: "/repo/browser-results/playwright.json" })).toBeUndefined()
}))

it.effect("ends a suite without a stored result at once and never where its empty success would be uploaded", () => Effect.sync(() => {
  const start = (cache: string | undefined) => spawnSync("bun", ["run", "browser", suite], { cwd: join(import.meta.dirname, "../../.."), encoding: "utf8",
    env: { ...process.env, REVIEW_DESK_BROWSER_REUSE: "1", TURBO_CACHE: cache } })
  const asked = start("local:rw,remote:r")
  expect(asked.status, asked.stderr).toBe(0)
  expect(asked.stdout).toContain(`No shared result of ${suite}, so its own job runs it`)
  for (const cache of ["remote:rw", "remote:wr", "local:rw,remote:w", "", undefined]) {
    const refused = start(cache)
    expect(refused.status, String(cache)).not.toBe(0)
    expect(refused.stderr).toContain("only read")
  }
}))

it.effect("shares the passing browser suites one after another and names the failed ones", () => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  const product = join(root, "packages/test-kit/dist/browser")
  mkdirSync(product, { recursive: true })
  const calls: string[] = []
  const image = "sha256:" + "a".repeat(64)
  const read = (command: string, ...args: string[]) => {
    const file = args[args.indexOf("--file") + 1]
    if (command !== "docker" || !file) throw new Error("Unexpected read")
    expect(readFileSync(file, "utf8")).toMatch(/^FROM mcr\.microsoft\.com\/playwright:.+@sha256:[0-9a-f]{64}\nCOPY .+ \/usr\/local\/bin\/bun\n$/u)
    return image
  }
  const failing = "inbox"
  const run = (command: string, args: string[], environment: Record<string, string>) => {
    calls.push([command, ...args].join(" "))
    if (command === "docker") return
    expect(existsSync(product)).toBe(false)
    expect(environment).toEqual({ REVIEW_DESK_VERIFIED_INSTALL: "linux/amd64", REVIEW_DESK_BROWSER_IMAGE_ID: image })
    writeSummary(root, "browser", [browserTask])
    const path = join(root, ".turbo/runs/browser.json")
    const summary: unknown = JSON.parse(readFileSync(path, "utf8"))
    if (!record(summary) || !Array.isArray(summary.tasks)) throw new Error("Missing summary")
    summary.tasks.push({ taskId: "@easter-review-desk/test-kit#browser:" + failing, execution: { exitCode: 1 } })
    writeFileSync(path, JSON.stringify(summary))
    browserResults(root, suite)
    throw new Error("turbo exited 1")
  }
  expect(shareBrowsers(root, [], read, run)).toEqual([])
  expect(shareBrowsers(root, [suite, failing], read, run)).toEqual([failing])
  expect(calls).toEqual([
    `bunx turbo run ${browserTask} @easter-review-desk/test-kit#browser:${failing} --concurrency=1 --continue=dependencies-successful --summarize`,
    "docker image rm " + image,
  ])
  expect(() => shareBrowsers(root, [suite], read, () => undefined)).toThrow("Expected a new Turbo summary")
  // A passed suite whose report GitHub would refuse counts as a failed one.
  expect(shareBrowsers(root, [suite], read, command => {
    if (command === "docker") return
    writeSummary(root, "refused", [browserTask])
    browserResults(root, suite, { skipped: 1 })
  })).toEqual([suite])
}))

function example(root: string) {
  mkdirSync(join(root, "apps/example"), { recursive: true })
  return ["apps/example/test/store.test.ts", "apps/example/test/runtime/entry.test.ts"]
}

it.effect("requires one fresh report for every selected server file", () => Effect.gen(function* () {
  const root = realpathSync(yield* tempFolder)
  const configs = join(root, "configs")
  const both = example(root)
  const folder = join(root, "apps/example/.turbo")
  const output = join(folder, "vitest-report.json")
  mkdirSync(folder)
  writeFileSync(output, "previous report")
  expect(prepareTests(root, configs, both).runs).toEqual([{ output, files: both }])
  expect(existsSync(output)).toBe(false)
  const outputs = turbo.tasks["@easter-review-desk/server#test"].outputs
  expect(outputs).toEqual([".turbo/vitest-report*.json"])

  const generated: unknown = yield* Effect.promise(() => import(pathToFileURL(join(configs, "example.mjs")).href))
  if (!record(generated) || typeof generated.default !== "function") throw new Error("Missing generated settings")
  const settings: unknown = Reflect.apply(generated.default, undefined, [{}])
  const result = yield* Effect.promise(() => Promise.resolve(settings))
  expect(result).toMatchObject({
    test: {
      include: ["test/runtime/entry.test.ts", "test/store.test.ts"], passWithNoTests: false,
      reporters: ["default", "json"], outputFile: { json: output },
    },
  })
  expect(prepareTests(root, configs, both.slice(1)).runs).toEqual([{ output, files: both.slice(1) }])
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

it.effect("shares each cached task and the root checks in the groups of GitHub", () => Effect.sync(() => {
  const uncached = "@easter-review-desk/deploy#build"
  const selected = { ...selection, tasks: [build, uncached, test, lint] }
  const graph = { tasks: { [uncached]: { cache: false }, [test]: { inputs: [] } } }
  expect(shareableGroups(selected, graph)).toEqual([
    { tasks: [build], checks: [], files: [] },
    { tasks: [test], checks: [], files: [files[0]] },
    { tasks: [lint], checks: [], files: [] },
    { tasks: [], checks: [checks.affected], files: [files[1]] },
  ])
  expect(cachedTasks(graph, [uncached, test, "unknown"])).toEqual([test, "unknown"])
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
  shareResults(root, remoteSettings, read, run, () => [])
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

it.effect("checks both reports when two packages share one hosted job and restores each report from cache", () =>
  Effect.gen(function* () {
    const root = realpathSync(yield* tempFolder)
    const { execute, write } = turboWorkspace(root)
    write("packages/gamma/package.json", { name: "gamma", version: "1.0.0", scripts: { test: "node test.mjs" } })
    write("packages/gamma/test.mjs", vite.replaceAll("beta", "gamma"))
    const packages = ["beta", "gamma"]
    const tasks = packages.map(name => name + "#test")
    const selected = { tasks, checks: [], files: packages.map(name => ({
      owner: name + "#test", file: "packages/" + name + "/test/input.test.ts", reasons: ["bun.lock"],
    })) }
    expect(execute(selected)).toEqual(["alpha#build", ...tasks])
    const reports = packages.map(name => join(root, "packages", name, ".turbo", "vitest-report.json"))
    const results = reports.map(path => readFileSync(path, "utf8"))
    expect(results[0]).not.toEqual(results[1])
    for (const path of reports) rmSync(path)
    expect(execute(selected)).toEqual([])
    expect(reports.map(path => readFileSync(path, "utf8"))).toEqual(results)
  }))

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
    const moved = { ...beta("one"), reasons: ["docs/deleted.json", "packages/beta/source.txt"], historical: ["docs/deleted.json"] }
    expect(execute({ ...changed, files: [moved, beta("two")] })).toEqual([])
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

const entry = (taskId: string, inputs: string[], dependencies: string[] = [], status = "MISS") => ({
  taskId, directory: "apps/" + String(taskId.split("#")[0]), dependencies, cache: { status },
  inputs: Object.fromEntries(inputs.map(input => [input, "0123456789abcdef"])),
})

// The planner counts a file that a served fixture reads for each test that reads the fixture.
it.effect("names the sample video of the served media fixture in the inputs of the test kit", () => Effect.sync(() => {
  const task = { ...entry(test, []), directory: "packages/test-kit" }
  const graph = { tasks: { [test]: turbo.tasks[test] } }
  expect(undeclaredFiles(graph, [task], task, declared["apps/server/test/http/media/fixtures.ts"])).toEqual([])
}))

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

it.effect("checks all remote readers in report order with at most four live compilers across summaries", () =>
  Effect.gen(function* () {
    const readers = Array.from({ length: 91 }, (_, index) => ({
      ...entry("package-" + String(index) + (index % 2 ? "#lint" : "#typecheck"), ["source.ts"]),
      cache: { status: "HIT", source: "REMOTE" },
    }))
    const release = Promise.withResolvers<undefined>()
    const releaseFirst = Promise.withResolvers<undefined>()
    const started: string[] = []
    const finished: string[] = []
    let active = 0
    let peak = 0
    const reports = [readers.slice(0, 2), [entry("web#build", []), ...readers.slice(2)]]
    const pending = checkReaderInputs(reports, 4, async task => {
      started.push(task.taskId)
      active++
      peak = Math.max(peak, active)
      await (task === readers[0] ? releaseFirst.promise : release.promise)
      finished.push(task.taskId)
      active--
      return [task.directory + "/source.ts", task.directory + "/extra.ts"]
    })
    const blocked = started.length
    release.resolve(undefined)
    releaseFirst.resolve(undefined)
    const results = yield* Effect.promise(() => pending)
    expect(blocked).toBe(4)
    expect(finished[0]).toBe(readers[1]?.taskId)
    expect(peak).toBe(4)
    expect(active).toBe(0)
    expect(started).toEqual(readers.map(reader => reader.taskId))
    expect(results).toEqual(readers.map(reader => ({ task: reader.taskId, files: [reader.directory + "/extra.ts"] })))
  }))

it.effect.each([0, -1, 1.5, Number.NaN])("rejects an invalid compiler count %s", capacity =>
  Effect.promise(() => expect(checkReaderInputs([], capacity, () => Promise.resolve([])))
    .rejects.toThrow("Expected a positive compiler count")))

it.effect("reports a failed program listing and checks the remaining readers", () =>
  Effect.gen(function* () {
    const failure = new Error("Cannot list input files")
    const tasks = Array.from({ length: 5 }, (_, index) => entry("package-" + String(index) + "#lint", ["source.ts"]))
    const completed: string[] = []
    const pending = checkReaderInputs([tasks], 4, task => {
      if (task.taskId === "package-0#lint") return Promise.reject(failure)
      completed.push(task.taskId)
      return Promise.resolve([task.directory + "/source.ts"])
    })
    yield* Effect.promise(() => expect(pending).rejects.toMatchObject({ name: "AggregateError", errors: [failure] }))
    expect(completed).toEqual(tasks.slice(1).map(task => task.taskId))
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
