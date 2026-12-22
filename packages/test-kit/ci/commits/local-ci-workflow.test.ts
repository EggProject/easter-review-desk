import { vi } from "vitest"
import { checks, controller } from "../../../../_github/scripts/config.ts"
import { createHash } from "node:crypto"
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  bounded, CheckFailed, Execution, Registry, treeManifest, VerificationFailed, Worker, type Job,
} from "../../../../_github/scripts/commits/local-ci-execution.ts"
import {
  discoverWorkflow, executeWorkflow, reviewedWorkflow, selectWorkflow, verifyWorkflow,
} from "../../../../_github/scripts/commits/local-ci-workflow.ts"
import { readBrowserResults } from "../../../../_github/scripts/commits/local-ci-plan.ts"
import { run, scripts, withProcessFixture } from "./process-fixture.ts"

// These fixtures exercise a four-group matrix, including its overflow boundary.
vi.mock(import("../../../../_github/scripts/config.ts"), async original => {
  const settings = await original()
  return { ...settings, planner: { ...settings.planner, maxBrowserGroups: 4 } }
})

const bytes = readFileSync(new URL("../../../../_github/workflows/ci.yml", import.meta.url))
const contents = bytes.toString("utf8")
const hostedPath = ".github/workflows/ci.yml"
const hostedContents = contents.replaceAll("_github/scripts/", ".github/scripts/")
const oid = "a".repeat(40)
const entry = (path: string, mode = "100644 blob") => [mode + " " + oid, path].join("\t") + "\0"

it.effect("matches the current literal pin and six local script prefixes", () => Effect.sync(() => {
  expect(Buffer.from(contents)).toEqual(bytes)
  expect(createHash("sha256").update(bytes).digest("hex")).toBe("ac4ed3f665ef145485b0e820c63f86a8d65c85c4028addef81d636ef010fac37")
  expect(contents).toMatch(/^ +bunx turbo run test --affected$/mu)
  expect(contents.match(/_github\/scripts\//gu)).toHaveLength(6)
  expect(contents).not.toContain(".github/scripts/")
  expect(verifyWorkflow(selectWorkflow(entry(reviewedWorkflow.path)), contents)).toEqual(reviewedWorkflow)
  for (const changed of [hostedContents, "X" + contents.slice(1), contents.slice(0, -1),
    contents.replace("bunx turbo run build", "bunx turbo run lint"),
    contents.replace("steps.select.outputs.tasks != ''", "steps.select.outputs.tasks == ''"),
    contents.replace("retain-on-failure", "off")]) {
    expect(() => verifyWorkflow(reviewedWorkflow, changed)).toThrow("differs")
  }
}))

it.effect("rejects the retired workflow and its command-only edit", () => Effect.sync(() => {
  const comments = `        # One task kind at a time, as before the affected selection: run together they starve the slower server tests.
        # One test package at a time too: next to the server and test-kit tests the archived image case of the stdio MCP tests took 3163 ms instead of 1149 ms (median of 5),
        # and the slowest case reached 4993 ms of the 5000 ms limit. One package at a time the case took 1224 ms (issue 328).
`
  const commandOnly = contents.replace("        run: |\n          bunx turbo run build", comments + "        run: |\n          bunx turbo run build")
  const serial = commandOnly.replace("bunx turbo run test --affected", "bunx turbo run test --affected --concurrency=1")
  expect(createHash("sha256").update(serial).digest("hex")).toBe("d164fe255eab4a8eb95ec9a1c69e6e9fea5a9c9541d49f0d0374cb86052b9846")
  for (const candidate of [serial, commandOnly]) {
    expect(() => verifyWorkflow(reviewedWorkflow, candidate)).toThrow("differs from the reviewed workflow")
  }
}))

it.effect("rejects hosted, missing, non-regular and malformed tree results", () => Effect.sync(() => {
  const local = entry(reviewedWorkflow.path)
  const hosted = entry(hostedPath)
  expect(selectWorkflow(entry(reviewedWorkflow.path, "100755 blob"))).toEqual(reviewedWorkflow)
  for (const tree of [hosted, hosted + local, local + hosted]) {
    expect(() => selectWorkflow(tree)).toThrow("forbidden hosted CI workflow")
  }
  expect(() => selectWorkflow(local + local)).toThrow("multiple workflow entries")
  expect(() => selectWorkflow("")).toThrow("candidate is missing _github/workflows/ci.yml")
  for (const mode of ["120000 blob", "040000 tree", "160000 commit"]) {
    expect(() => selectWorkflow(entry(reviewedWorkflow.path, mode))).toThrow("tracked regular file")
  }
  for (const tree of [local.slice(0, -1), entry(reviewedWorkflow.path, "invalid"), entry("_github/workflows/other.yml")]) {
    expect(() => selectWorkflow(tree)).toThrow("malformed")
  }
}))

it.effect("verifies the local-only head and rejects a mixed head in real bare Git history", () => withProcessFixture(async (root) => {
  const history = join(root, "history.git")
  const env = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
  function git(...args: string[]): string {
    const result = run("git", args, root, env)
    expect(result.status, result.stderr).toBe(0)
    return result.stdout
  }
  git("init", "--bare", "--template=", "--object-format=sha1", history)
  function commitWorkflow(path: string, text: string): string {
    mkdirSync(join(root, dirname(path)), { recursive: true })
    writeFileSync(join(root, path), text)
    git("--git-dir=" + history, "--work-tree=" + root, "add", "--", path)
    const tree = git("--git-dir=" + history, "write-tree").trim()
    return git("--git-dir=" + history, "-c", "user.name=CI fixture", "-c", "user.email=ci@example.invalid",
      "commit-tree", tree, "-m", "Workflow layout fixture").trim()
  }
  const head = commitWorkflow(reviewedWorkflow.path, contents)
  const mixed = commitWorkflow(hostedPath, hostedContents)
  writeFileSync(join(root, reviewedWorkflow.path), "working tree decoy")
  const discover = (revision: string) =>
    discoverWorkflow((_step, ...args) => Promise.resolve(git("--git-dir=" + history, ...args)), revision)
  const selected = await discover(head)
  const blob = git("--git-dir=" + history, "show", head + ":" + selected.path)
  const verified = verifyWorkflow(selected, blob)
  expect(verified).toEqual(reviewedWorkflow)
  await expect(discover(mixed)).rejects.toThrow("forbidden hosted CI workflow")

  const affected = join(verified.scripts, "affected")
  cpSync(join(scripts, "../affected"), join(root, affected), { recursive: true })
  for (const file of ["config.ts", "config.json", "test-inputs.json"]) {
    cpSync(join(scripts, "..", file), join(root, verified.scripts, file))
  }
  writeFileSync(join(root, "package.json"), '{"workspaces":[]}')
  writeFileSync(join(root, "turbo.json"), '{"tasks":{}}')
  const plan = run("bun", ["run", affected + "/select.ts", "--plan", head, head], root, {
    ...env, GIT_DIR: history, GIT_WORK_TREE: root,
  })
  expect(plan.status, plan.stderr).toBe(0)
  expect(plan.stdout).toBe("install false\n")
}))

const head = "a".repeat(40)
const main = "c".repeat(40)
const comparison = "d".repeat(40)
const browser = (suite: string) => `@easter-review-desk/test-kit#browser:${suite}`
const builds: Record<string, readonly string[]> = {
  "@scope/web#build": ["@scope/contract#build"], "@scope/extension#build": [], "@scope/contract#build": [],
  [browser("alpha")]: ["@scope/extension#build", "@scope/web#build"], [browser("ci-browser-smoke")]: ["@scope/extension#build"],
}
const matrix = { include: [
  { id: 1, suites: "alpha ci-browser-smoke", prerequisites: "@scope/extension#build @scope/web#build" },
  { id: 2, suites: "beta theme-screens", prerequisites: "" },
  { id: 3, suites: "bravo", prerequisites: "" },
  { id: 4, suites: "bz", prerequisites: "" },
] }

interface Call {
  readonly step: string
  readonly cwd: string
  readonly argv: readonly string[]
  readonly home: string | undefined
  readonly env: Readonly<Record<string, string>>
}

function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  const settled: { resolve?: () => void } = {}
  const promise = new Promise<void>((settle) => { settled.resolve = settle })
  return { promise, resolve: () => settled.resolve?.() }
}

const rootDir = "/repo/packages/test-kit/browser"
function reportFor(names: string[]) {
  const specs = names.map((id) => ({
    id, ok: true,
    file: id.endsWith(".spec.ts") ? id : id === "headed" ? "ci-browser-smoke/extension.SPEC.ts" : id + "/nested/cart.SPEC.ts",
    title: id === "headed" ? "the headed MV3 worker captures the reference colours and returns the request ID" : "cart",
    tests: [{ status: "expected", expectedStatus: "passed", results: [{ status: "passed", retry: 0, errors: [] }] }],
  }))
  return { config: { rootDir, projects: [{ testDir: rootDir, repeatEach: 1, retries: 0 }] }, errors: [],
    stats: { startTime: new Date().toISOString(), expected: specs.length, unexpected: 0, skipped: 0, flaky: 0 }, suites: [{ specs: [], suites: [{ specs }] }] }
}

// Every process the workflow starts is answered here, so no Git, Bun, Turbo or Docker process runs.
class FakeExecution extends Execution {
  readonly calls: Call[] = []
  readonly gates = new Map<string, ReturnType<typeof deferred>>()
  readonly parallel = deferred()
  readonly third = deferred()
  readonly fourth = deferred()
  readonly refill = deferred()
  webOnly = false
  holdChecks = false
  includeThemeScreens = false
  readonly smoke = deferred()
  releaseImmediately = false
  themeScreensOnly = false
  wrongWorkers = false
  wrongShard = false
  readonly configuredFiles = [...controller.themeScreenFiles]
  readonly checkoutFiles = [...controller.themeScreenFiles]
  readonly reportedFiles = controller.themeScreenFiles.map(file => "theme-screens/" + file)
  empty = false
  invalidImage = false
  cleanupFailure = false
  active = 0
  peak = 0
  failing: string | undefined

  override async run(step: string, cwd: string, argv: readonly [string, ...string[]],
    options: { readonly job?: Job; readonly env?: Readonly<Record<string, string>>; readonly cleanup?: boolean; readonly validation?: boolean } = {}) {
    if (!options.cleanup) this.signal.throwIfAborted()
    this.calls.push({ step, cwd, argv, home: options.job?.environment().HOME, env: options.env ?? {} })
    const stdout = await this.answer(step, cwd, argv, options.env)
    if (step.endsWith(" tests")) {
      const file = options.env?.PLAYWRIGHT_JSON_OUTPUT_FILE
      if (!file || !argv.includes("--reporter=list,json")) throw new Error("missing reporter")
      const names = step === "headed-smoke tests" ? ["ci-browser-smoke", "headed"]
        : [argv[3] ?? "", ...argv.slice(4).filter((arg) => arg.startsWith("browser/")).map((arg) => arg.split("/")[1] ?? "")]
      const shard = argv.find((arg) => arg.startsWith("--shard="))
      const [current = 0, total = 0] = shard?.slice("--shard=".length).split("/").map(Number) ?? []
      const report = reportFor(shard ? this.reportedFiles.filter((_, index) => index % total === current - 1) : names)
      const workers = Number(argv.find(arg => arg.startsWith("--workers="))?.split("=")[1])
      Object.assign(report.config, { workers: this.wrongWorkers ? workers + 1 : workers })
      if (shard) Object.assign(report.config, { shard: { current: this.wrongShard ? current + 1 : current, total } })
      writeFileSync(join(cwd, file.slice(6)), JSON.stringify(report))
    }
    this.results.push({ step, cwd, args: argv, exitCode: 0, signal: null })
    return stdout
  }

  private async answer(step: string, cwd: string, argv: readonly string[], env?: Readonly<Record<string, string>>): Promise<string> {
    const [command, ...args] = argv
    const text = args.join(" ")
    if (command === "git" && args[0] === "clone") {
      const target = args.at(-1) ?? ""
      mkdirSync(join(target, "packages/test-kit"), { recursive: true })
      writeFileSync(join(target, "package.json"), JSON.stringify({ workspaces: ["packages/test-kit"] }))
      writeFileSync(join(target, "bun.lock"), "lock")
      mkdirSync(join(target, "scripts/browser"), { recursive: true })
      writeFileSync(join(target, "scripts/browser/index.ts"), "image inputs")
      writeFileSync(join(target, "scripts/browser/docker-resources.ts"), "image inputs")
    }
    if (command === "git" && args[0] === "checkout") {
      const settings = join(cwd, controller.scripts, "config.json")
      mkdirSync(dirname(settings), { recursive: true })
      writeFileSync(settings, JSON.stringify({ controller: { themeScreenFiles: this.configuredFiles } }))
      const directory = join(cwd, "packages/test-kit/browser/theme-screens")
      mkdirSync(directory, { recursive: true })
      for (const file of this.checkoutFiles) writeFileSync(join(directory, file), "")
      writeFileSync(join(directory, "config.ts"), "")
    }
    if (command === "git" && args[0] === "rev-parse") return `${head}\n${main}\n${"9".repeat(40)}\n`
    if (command === "git" && args[0] === "status") return "## HEAD (no branch)\n"
    if (command === "bun" && args[0] === "--version") return "1.4.5\n"
    if (command === "node" && args[0] === "--version") return "v26.13.1\n"
    if (command === "bun" && args[0] === "install") {
      mkdirSync(join(cwd, "node_modules/tool"), { recursive: true })
      writeFileSync(join(cwd, "node_modules/tool/index.js"), "tool")
    }
    if (step === "root checks" && this.holdChecks) await this.fourth.promise
    if (text.includes("--plan")) return "install true\ncheck " + checks.affected + "\n"
    if (text.includes("browser-plan.ts") && this.themeScreensOnly) {
      return JSON.stringify({ include: [{ id: 1, suites: "theme-screens", prerequisites: "" }] })
    }
    if (text.includes("browser-plan.ts")) {
      if (this.empty) return JSON.stringify({ include: [] })
      if (this.webOnly) return JSON.stringify({ include: [
        { id: 1, suites: "ci-browser-smoke video-marks", prerequisites: "@scope/web#build" },
        { id: 2, suites: "html-anchor", prerequisites: "" },
        { id: 3, suites: "image-pair", prerequisites: "" },
        { id: 4, suites: "inbox", prerequisites: "" },
      ] })
      return JSON.stringify(this.includeThemeScreens ? matrix : {
        include: matrix.include.map((group) => ({ ...group, suites: group.suites.replace(" theme-screens", "") })),
      })
    }
    if (text.includes("affected/select.ts")) return "selection " + JSON.stringify({
      base: comparison, head, files: [{ owner: checks.affected, file: "packages/test-kit/ci/affected/check.test.ts", reasons: ["test"] }],
    }) + "\ncheck " + checks.affected + "\n"
    if (step === "root checks") {
      const folder = join(cwd, "packages/test-kit")
      const config = readFileSync(join(env?.REVIEW_DESK_TEST_CONFIGS ?? "", "test-kit.mjs"), "utf8")
      const output = config.match(/"json":"([^"]+)"/)?.[1]
      if (!output) throw new Error("Missing reporter")
      writeFileSync(output, JSON.stringify({ success: true, testResults: [
        { name: join(folder, "ci/affected/check.test.ts"), status: "passed", assertionResults: [{ status: "passed" }] },
      ] }))
    }
    if (command === "docker" && args[1] === "rm" && this.cleanupFailure) throw new Error("temporary image removal failed")
    if (command === "docker" && args[0] === "info") return "linux\n"
    if (command === "docker" && args[0] === "image") return `sha256:${"7".repeat(64)} linux/${this.invalidImage ? "386" : process.arch === "arm64" ? "arm64" : "amd64"}\n`
    if (command === "bun" && args[0] === "-e") return `sha256:${"7".repeat(64)}\n`
    if (command === "mkdir") mkdirSync(join(cwd, args.at(-1) ?? ""), { recursive: true })
    if (command === "bunx") return this.turbo(cwd, args)
    if (step.endsWith(" tests")) {
      const gate = deferred()
      this.gates.set(step, gate)
      this.active++
      this.peak = Math.max(this.peak, this.active)
      if (step.startsWith("theme-screens-")) this.refill.resolve()
      if (this.active === 2) this.parallel.resolve()
      if (this.gates.size === 3) this.third.resolve()
      if (this.gates.size === 4) this.fourth.resolve()
      if (step === "headed-smoke tests") this.smoke.resolve()
      if (this.releaseImmediately || step.startsWith("theme-screens-")) gate.resolve()
      try {
        await gate.promise
      } finally {
        this.active--
      }
      if (step === this.failing) throw new CheckFailed(`${step} exited 1`)
      return "  ✓  1 ci-browser-smoke/extension.SPEC.ts:13:1 › the headed MV3 worker captures the reference colours and returns the request ID (1s)\n"
    }
    return ""
  }

  private turbo(cwd: string, args: readonly string[]): string {
    const graph: typeof builds = this.webOnly ? { [browser("ci-browser-smoke")]: ["@scope/web#build"] } : builds
    const ids = args.slice(2).filter((arg) => !arg.startsWith("--"))
    const node = (taskId: string) => ({ taskId, hash: "0123456789abcdef", directory: `apps/${taskId.split("/")[1]?.split("#")[0] ?? ""}`,
      outputs: taskId.endsWith("#build") ? ["dist/**"] : [], dependencies: graph[taskId] ?? [] })
    const closed = new Set<string>()
    const visit = (id: string): void => {
      if (closed.has(id)) return
      closed.add(id)
      for (const dependency of graph[id] ?? []) visit(dependency)
    }
    ids.forEach(visit)
    if (args.includes("--dry=json")) return JSON.stringify({ turboVersion: "2.11.10", tasks: [...closed].map(node) })
    for (const id of ids) {
      mkdirSync(join(cwd, node(id).directory, "dist"), { recursive: true })
      writeFileSync(join(cwd, node(id).directory, "dist/index.js"), id)
    }
    mkdirSync(join(cwd, ".turbo/runs"), { recursive: true })
    writeFileSync(join(cwd, ".turbo/runs", `${String(this.calls.length)}.json`), JSON.stringify({ turboVersion: "2.11.10",
      tasks: ids.map((id) => ({ ...node(id), execution: { exitCode: 0 }, cache: { status: "MISS" } })) }))
    return ""
  }
}

function workflow(root: string, signal = new AbortController().signal, browserSlots?: number, themeScreenShards?: number) {
  mkdirSync(join(root, "evidence"))
  const execution = new FakeExecution(join(root, "evidence"), signal)
  const inputs = { head, target: "b".repeat(40), main, comparison, workflow: reviewedWorkflow }
  const promise = executeWorkflow(execution, new Worker(join(root, "worker")), join(root, "history.bundle"), inputs, undefined, browserSlots, themeScreenShards)
  promise.catch(() => undefined)
  return { execution, promise }
}

it.effect("runs every group and a full headed smoke invocation with the workflow options", () =>
  withProcessFixture(async (root) => {
    const { execution, promise } = workflow(root)
    execution.webOnly = true
    execution.releaseImmediately = true
    await promise
    const commands = execution.calls.map(({ argv }) => argv)
    expect(commands).toContainEqual(["bun", "run", "_github/scripts/affected/browser-plan.ts", comparison, head])
    const build = ["bunx", "turbo", "run", "@scope/web#build", "--only", "--cache=local:w", "--summarize"]
    expect(commands.filter(args => args.includes("--summarize"))).toEqual([build])
    const launches = commands.filter(args => args[2] === "browser")
    const options = ["--update-snapshots=none", "--trace", "retain-on-failure", "--output", "/repo/browser-results/raw"]
    const excluded = "(^| )ci-browser-smoke/extension\\.SPEC\\.ts the headed MV3 worker captures the reference colours and returns the request ID$"
    const groups = [["ci-browser-smoke", "browser/video-marks/"], ["html-anchor"], ["image-pair"], ["inbox"]]
    expect(launches).toHaveLength(groups.length + 1)
    for (const group of groups) {
      expect(launches).toContainEqual(["bun", "run", "browser", ...group, ...options, "--grep-invert", excluded,
        expect.stringMatching(/^--workers=[1-9]\d*$/u), "--reporter=list,json"])
    }
    expect(launches.at(-1)).toEqual(["bun", "run", "browser", "ci-browser-smoke", ...options,
      `--workers=${String(controller.browserWorkers.perJob)}`, "--reporter=list,json"])
  }))

it.effect("rejects a launcher that ignores its worker allocation", () => Effect.sync(() => {
  const report = reportFor(["ci-browser-smoke"])
  Object.assign(report.config, { workers: 5 })
  expect(() => readBrowserResults(report, ["ci-browser-smoke"], false, 0, undefined, 2)).toThrow("worker count")
}))

const matrixSteps = matrix.include.map(({ id }) => `browser-${String(id)} tests`)
const tests = (execution: FakeExecution) => execution.calls.filter(({ step }) => step.endsWith(" tests")).map(({ step }) => step)

it.effect.each([1, 2, 4])("runs all four browser groups at once and keeps the smoke for after the matrix with %i shards", (count) => withProcessFixture(async (root) => {
  const { execution, promise } = workflow(root, undefined, undefined, count)
  execution.includeThemeScreens = true
  execution.holdChecks = true
  await execution.fourth.promise
  expect(execution.active).toBe(4)
  expect(tests(execution).toSorted()).toEqual(matrixSteps)
  for (const call of execution.calls.filter(call => call.step.endsWith(" tests"))) {
    expect(call.argv).toContain("--workers=2")
  }
  execution.gates.get("browser-2 tests")?.resolve()
  await execution.refill.promise
  if (count === 1) expect(execution.calls.find(call => call.step === "theme-screens-1 tests")?.argv).toContain("--workers=4")
  expect(tests(execution)[4]).toBe(`theme-screens-${String(count)} tests`)
  execution.gates.get("browser-1 tests")?.resolve()
  execution.gates.get("browser-3 tests")?.resolve()
  execution.gates.get("browser-4 tests")?.resolve()
  await execution.smoke.promise
  expect(execution.active).toBe(1)
  execution.gates.get("headed-smoke tests")?.resolve()
  const result = await promise
  expect(execution.peak).toBe(4)
  const shards = execution.calls.filter(({ step }) => step.startsWith("theme-screens-") && step.endsWith(" tests"))
  expect(shards.map(({ argv }) => argv.find((arg) => arg.startsWith("--shard="))).sort())
    .toEqual(count === 1 ? ["--shard=1/1"] : count === 2 ? ["--shard=1/2", "--shard=2/2"] : ["--shard=1/4", "--shard=2/4", "--shard=3/4", "--shard=4/4"])
  for (const { argv } of shards) expect(argv).toEqual(expect.arrayContaining(["theme-screens", "--fully-parallel"]))
  expect(result.groups.map(({ id }) => id)).toEqual([1, 2, 3, 4])
  const homes = new Set(execution.calls.filter(({ step }) => step.endsWith(" tests")).map(({ home }) => home))
  expect(homes.size).toBe(5 + count)
  expect(result.artifacts.install).toEqual({ produced: 1, materialized: 6 + count, rejected: 0, bypassed: 0 })
  expect(result.artifacts.build).toEqual({ produced: 3, materialized: 1, rejected: 0, bypassed: 0 })
  const builds = execution.calls.filter(({ step }) => step.endsWith(" prerequisites")).map(({ step, argv }) => [step, ...argv.slice(3)])
  expect(builds).toEqual([["browser-1 prerequisites", "@scope/contract#build", "@scope/extension#build", "@scope/web#build",
    "--only", "--cache=local:w", "--summarize"]])
  expect(existsSync(join(root, "worker/headed-smoke/apps/extension/dist/index.js"))).toBe(true)
  expect(existsSync(join(root, "worker/headed-smoke/apps/web/dist"))).toBe(false)
  expect(execution.calls.find(({ step }) => step === "root checks")?.argv.at(-1)).toBe(checks.affected)
}))

it.effect("runs two browser groups at once, refills a freed slot and keeps the smoke for after the matrix", () => withProcessFixture(async (root) => {
  const { execution, promise } = workflow(root, undefined, 2)
  await execution.parallel.promise
  expect(tests(execution).toSorted()).toEqual(["browser-1 tests", "browser-2 tests"])
  execution.gates.get("browser-2 tests")?.resolve()
  await execution.third.promise
  expect(tests(execution)[2]).toBe("browser-3 tests")
  execution.gates.get("browser-1 tests")?.resolve()
  await execution.fourth.promise
  expect(execution.active).toBe(2)
  execution.gates.get("browser-3 tests")?.resolve()
  execution.gates.get("browser-4 tests")?.resolve()
  await execution.smoke.promise
  expect(execution.active).toBe(1)
  execution.gates.get("headed-smoke tests")?.resolve()
  const result = await promise
  expect(execution.peak).toBe(2)
  expect(result.groups.map(({ id }) => id)).toEqual([1, 2, 3, 4])
  const homes = new Set(execution.calls.filter(({ step }) => step.endsWith(" tests")).map(({ home }) => home))
  expect(homes.size).toBe(5)
  expect(result.artifacts.install).toEqual({ produced: 1, materialized: 6, rejected: 0, bypassed: 0 })
  expect(result.artifacts.build).toEqual({ produced: 3, materialized: 1, rejected: 0, bypassed: 0 })
  const builds = execution.calls.filter(({ step }) => step.endsWith(" prerequisites")).map(({ step, argv }) => [step, ...argv.slice(3)])
  expect(builds).toEqual([["browser-1 prerequisites", "@scope/contract#build", "@scope/extension#build", "@scope/web#build",
    "--only", "--cache=local:w", "--summarize"]])
  expect(existsSync(join(root, "worker/headed-smoke/apps/extension/dist/index.js"))).toBe(true)
  expect(existsSync(join(root, "worker/headed-smoke/apps/web/dist"))).toBe(false)
  expect(execution.calls.find(({ step }) => step === "root checks")?.argv.at(-1)).toBe(checks.affected)
}))

it.effect("drains every group after a failure and keeps the failing verdict", () => withProcessFixture(async (root) => {
  const { execution, promise } = workflow(root, undefined, 2)
  execution.failing = "browser-1 tests"
  await execution.parallel.promise
  for (const step of ["browser-1 tests", "browser-2 tests"]) execution.gates.get(step)?.resolve()
  await execution.fourth.promise
  expect(tests(execution).slice(2).toSorted()).toEqual(["browser-3 tests", "browser-4 tests"])
  for (const step of ["browser-3 tests", "browser-4 tests"]) execution.gates.get(step)?.resolve()
  await execution.smoke.promise
  execution.gates.get("headed-smoke tests")?.resolve()
  await expect(promise).rejects.toThrow("browser-1 tests exited 1")
  expect(execution.calls.map(({ step }) => step)).toContain("browser-1 list failure artifacts")
  expect(tests(execution)).toHaveLength(5)
}))

it.effect("starts no queued group or smoke after cancellation", () => withProcessFixture(async (root) => {
  const controller = new AbortController()
  const { execution, promise } = workflow(root, controller.signal, 2)
  await execution.parallel.promise
  controller.abort(new Error("local CI interrupted"))
  for (const gate of execution.gates.values()) gate.resolve()
  await expect(promise).rejects.toThrow("local CI interrupted")
  expect(tests(execution).toSorted()).toEqual(["browser-1 tests", "browser-2 tests"])
  expect(execution.calls.at(-1)?.argv.slice(0, 3)).toEqual(["docker", "image", "rm"])
}))

it.effect("interrupts a private Bun job group including its grandchild before cleanup", () =>
  withProcessFixture((root) => {
    const grandchild = [
      'process.on("SIGTERM", () => { require("node:fs").writeFileSync("closed", "stopped"); process.exit(1) })',
      'process.kill(Number(process.env.RUNNER), "SIGUSR2")',
      'new MessageChannel().port1.ref()',
    ].join("\n")
    const child = [
      'require("node:child_process").spawn(process.execPath, ["-e", ' + JSON.stringify(grandchild) +
        '], { stdio: "inherit" })',
    ].join("\n")
    const executionPath = join(scripts, "local-ci-execution.ts")
    const program = [
      `import { Execution, Worker } from ${JSON.stringify(executionPath)}`,
      'const interruption = new AbortController()',
      'process.on("SIGUSR2", () => interruption.abort())',
      'const job = new Worker("work").job("browser")',
      'const execution = new Execution(".", interruption.signal)',
      `await execution.run("browser", ".", [process.execPath, "-e", ${JSON.stringify(child)}], { job, env: { RUNNER: String(process.pid) } }).catch(() => {})`,
      'if (!interruption.signal.aborted) process.exit(1)',
    ].join("\n")
    const result = run("bun", ["-e", program], root)
    expect(result.status, result.stderr).toBe(0)
    expect(readFileSync(join(root, "closed"), "utf8")).toBe("stopped")
  }))

it.effect("builds the browser image once and hands every browser job the verified ID", () => withProcessFixture(async (root) => {
  const { execution, promise } = workflow(root)
  execution.releaseImmediately = true
  const result = await promise
  expect(result.artifacts.image.produced).toBe(1)
  const reference = execution.calls.find(call => call.step.endsWith(" browser image"))?.env.REVIEW_DESK_IMAGE_REFERENCE
  expect(reference).toMatch(/^review-desk-test:/)
  expect(execution.calls.at(-1)?.argv).toEqual(["docker", "image", "rm", "--no-prune", reference])
  expect(execution.calls.filter(call => call.argv[2] === "rm")).toHaveLength(1)
  expect(result.observed).toEqual(["alpha", "beta", "bravo", "bz", "ci-browser-smoke"])
  expect(execution.calls.filter(({ argv }) => argv[1] === "-e")).toHaveLength(1)
  for (const call of execution.calls.filter(({ step }) => step.endsWith(" tests"))) {
    expect(call.env.REVIEW_DESK_BROWSER_IMAGE_ID).toBe(`sha256:${"7".repeat(64)}`)
  }
}))

it.effect("produces once per key, reuses a verified entry and reproduces a corrupt one with its dependents", () => Effect.promise(async () => {
  const registry = new Registry()
  let productions = 0
  const produce = () => Promise.resolve(`value ${String(++productions)}`)
  const [first, second] = await Promise.all([
    registry.use("install", { lock: 1 }, produce, (value, fresh) => Promise.resolve({ value, fresh })),
    registry.use("install", { lock: 1 }, produce, (value, fresh) => Promise.resolve({ value, fresh })),
  ])
  expect(first).toEqual({ value: "value 1", fresh: true })
  expect(second).toEqual({ value: "value 1", fresh: false })
  expect(productions).toBe(1)
  const parent = registry.key("install", { lock: 1 })
  await registry.use("build", { task: "web" }, produce, (value) => Promise.resolve(value), [parent])
  expect(await registry.use("install", { lock: 2 }, produce, (value) => Promise.resolve(value))).toBe("value 3")
  let corrupt = true
  const consumed = await registry.use("install", { lock: 1 }, produce, (value) => {
    if (corrupt) {
      corrupt = false
      return Promise.reject(new VerificationFailed("copy differs"))
    }
    return Promise.resolve(value)
  })
  expect(consumed).toBe("value 4")
  expect(registry.has("build", { task: "web" })).toBe(false)
  expect(registry.counts.install).toEqual({ produced: 3, materialized: 0, rejected: 1, bypassed: 0 })
  await expect(registry.use("install", { lock: 3 }, produce, () => Promise.reject(new VerificationFailed("fresh copy differs"))))
    .rejects.toThrow("fresh copy differs")
  expect(await registry.use("image", undefined, produce, (value) => Promise.resolve(value))).toBe("value 6")
  expect(registry.counts.image.bypassed).toBe(1)
}))

it.effect("records content in the manifest and rejects a link that leaves the tree", () => withProcessFixture((root) => {
  mkdirSync(join(root, "out/dist"), { recursive: true })
  writeFileSync(join(root, "out/dist/a.js"), "a")
  const before = treeManifest(root, ["out/dist"], true)
  writeFileSync(join(root, "out/dist/a.js"), "b")
  expect(treeManifest(root, ["out/dist"], true).digest).not.toBe(before.digest)
  symlinkSync("../../../outside", join(root, "out/dist/escape"))
  expect(() => treeManifest(join(root, "out"), ["dist"], true)).toThrow("unsafe link")
}))

it.effect("bounds the pool and reports cancellation of queued work", () => Effect.promise(async () => {
  const controller = new AbortController()
  const started: number[] = []
  const failures = await bounded([1, 2, 3, 4], 2, controller.signal, async (item) => {
    started.push(item)
    if (item === 2) controller.abort(new Error("stop"))
    await Promise.resolve()
  })
  expect(started).toEqual([1, 2])
  expect(failures).toHaveLength(1)
}))

it.effect("rejects incomplete, extra, repeated and unsuccessful Playwright evidence", () => Effect.sync(() => {
  const planned = ["alpha", "beta"]
  const report = reportFor(planned)
  expect(readBrowserResults(report, planned, false)).toEqual(planned)
  const prior = { current: 1, total: 4, ids: new Set<string>() }
  const split = { ...report, config: { ...report.config, workers: 1, shard: { current: 1, total: 4 } } }
  expect(() => readBrowserResults(split, planned, false, 0, { ...prior, current: 2 })).toThrow("shard")
  expect(readBrowserResults(split, planned, false, 0, prior)).toEqual(planned)
  expect(() => readBrowserResults(split, planned, false, 0, prior)).toThrow("duplicate")
  expect(() => readBrowserResults(report, planned, false, Date.parse(report.stats.startTime) + 1)).toThrow()
  for (const invalid of [null, {}, reportFor(["alpha"]), reportFor([...planned, "extra"]), reportFor([...planned, "alpha"]),
    { ...report, errors: [{}] }, { ...report, suites: [null] }]) {
    expect(() => readBrowserResults(invalid, planned, false)).toThrow()
  }
  expect(() => readBrowserResults(reportFor(["ci-browser-smoke"]), ["ci-browser-smoke"], true)).toThrow()
  const results = report.suites[0]?.suites[0]?.specs[0]?.tests[0]?.results
  if (!results) throw new Error("missing fixture")
  for (const status of ["skipped", "failed", "timedOut", "interrupted"]) {
    results.splice(0, 1, { status, retry: 0, errors: [] })
    expect(() => readBrowserResults(report, planned, false)).toThrow()
  }
  results.length = 0
  expect(() => readBrowserResults(report, planned, false)).toThrow()
}))

it.effect("does not prepare an image without browser groups", () => withProcessFixture(async (root) => {
  const { execution, promise } = workflow(root)
  execution.empty = true
  expect((await promise).artifacts.image.produced).toBe(0)
  expect(tests(execution)).toEqual([])
}))

it.effect("retains validation and cleanup errors when both fail", () => withProcessFixture(async (root) => {
  const { execution, promise } = workflow(root)
  execution.invalidImage = true
  execution.cleanupFailure = true
  await expect(promise).rejects.toThrow(/platform differs[\s\S]*temporary image removal failed/)
}))

it.effect("rejects an incompatible image before launching any suite", () => withProcessFixture(async (root) => {
  const { execution, promise } = workflow(root)
  execution.invalidImage = true
  await expect(promise).rejects.toThrow("platform differs")
  expect(tests(execution)).toEqual([])
}))

it.effect.each([1, 2, 4])("partitions only selected theme screen tests across %i isolated jobs", (count) => withProcessFixture(async (root) => {
  const { execution, promise } = workflow(root, undefined, undefined, count)
  execution.themeScreensOnly = true
  execution.releaseImmediately = true
  const result = await promise
  expect(result.observed).toEqual(["theme-screens"])
  const calls = execution.calls.filter(({ step }) => step.endsWith(" tests"))
  expect(new Set(calls.map(({ cwd }) => cwd)).size).toBe(count)
  for (const { argv } of calls) {
    expect(argv.slice(0, 4)).toEqual(["bun", "run", "browser", "theme-screens"])
    expect(argv).toContain("--fully-parallel")
    expect(argv).not.toContain("--workers=1")
    const limits = calls.map(call => Number(call.argv.find(arg => arg.startsWith("--workers="))?.split("=")[1]))
    expect(limits.every(limit => limit > 0 && limit <= 5)).toBe(true)
    if (count <= 2) expect(argv).toContain("--workers=5")
  }
}))

it.effect.each(["complete", "unreported"])("checks a new declared theme spec across all shards (%s)", change =>
  withProcessFixture(async (root) => {
    const { execution, promise } = workflow(root, undefined, undefined, 2)
    execution.themeScreensOnly = true
    execution.releaseImmediately = true
    execution.configuredFiles.push("new.spec.ts")
    execution.checkoutFiles.push("new.spec.ts")
    if (change === "complete") {
      execution.reportedFiles.push("theme-screens/new.spec.ts")
      expect((await promise).observed).toEqual(["theme-screens"])
    } else {
      await expect(promise).rejects.toThrow("theme-screens files differ in Playwright reports")
    }
  }))

it.effect.each(["removed", "duplicate"])("rejects a %s trusted spec in the candidate list", change =>
  withProcessFixture(async (root) => {
    const { execution, promise } = workflow(root)
    execution.themeScreensOnly = true
    execution.releaseImmediately = true
    if (change === "removed") {
      execution.configuredFiles.pop()
      execution.checkoutFiles.pop()
      execution.reportedFiles.pop()
    } else execution.configuredFiles.push(...controller.themeScreenFiles)
    await expect(promise).rejects.toThrow("Invalid theme-screens file list")
    expect(tests(execution)).toEqual([])
  }))

it.effect.each(["missing", "extra", "replaced"])("rejects checkout with %s theme screen file", change =>
  withProcessFixture(async (root) => {
    const { execution, promise } = workflow(root)
    execution.themeScreensOnly = true
    if (change !== "extra") execution.checkoutFiles.pop()
    if (change !== "missing") execution.checkoutFiles.push("unknown.spec.ts")
    await expect(promise).rejects.toThrow("theme-screens files differ in checkout")
    expect(tests(execution)).toEqual([])
  }))

it.effect.each([
  ["missing", "theme-screens files differ in Playwright reports"],
  ["extra", "theme-screens files differ in Playwright reports"],
  ["replaced", "theme-screens files differ in Playwright reports"],
  ["foreign", "foreign Playwright file"],
  ["duplicate", "duplicate Playwright spec"],
  ["worker mismatch", "Playwright worker count differs from plan"],
  ["shard mismatch", "Playwright shard differs from plan"],
] as const)("rejects invalid theme screen evidence across shards (%s)", ([change, error]) => withProcessFixture(async (root) => {
  const { execution, promise } = workflow(root, undefined, undefined, 2)
  execution.themeScreensOnly = true
  const files = execution.reportedFiles
  if (change === "missing" || change === "replaced") files.pop()
  if (change === "extra" || change === "replaced") files.push("theme-screens/unknown.spec.ts")
  if (change === "foreign") files.push("other/sample.spec.ts")
  if (change === "duplicate") files.splice(1, 0, files[0] ?? "")
  execution.wrongWorkers = change === "worker mismatch"
  execution.wrongShard = change === "shard mismatch"
  await expect(promise).rejects.toThrow(error)
}))
