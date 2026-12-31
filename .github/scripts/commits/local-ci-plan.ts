import { checks as ids, planner, plannerTest } from "../config.ts"
import { isObject } from "effect/Predicate"
import { isRootCheckId, type RootCheckId } from "../affected/root-checks.ts"

const taskId = /^(?:\/\/|(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)#[a-zA-Z0-9_][a-zA-Z0-9_:-]*$/u
const suiteName = /^[a-z0-9][a-z0-9-]*$/u
export const { maxBrowserGroups } = planner

export interface Plan {
  readonly install: boolean
  readonly checks: readonly RootCheckId[]
}

export interface BrowserGroup {
  readonly id: number
  readonly suites: readonly string[]
  readonly prerequisites: readonly string[]
}

export interface TurboTask {
  readonly taskId: string
  readonly hash: string
  readonly directory: string
  readonly outputs: readonly string[]
  readonly dependencies: readonly string[]
}

export interface ExecutedTask extends TurboTask {
  readonly exitCode: number
  readonly cache: string
}

export interface TurboGraph {
  readonly turboVersion: string
  readonly tasks: readonly TurboTask[]
}

export interface TurboSummary {
  readonly turboVersion: string
  readonly tasks: readonly ExecutedTask[]
}

function unique(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length
}

function lines(output: string): string[] {
  return output.trimEnd() === "" ? [] : output.trimEnd().split("\n")
}

export function isTaskId(value: unknown): value is string {
  return typeof value === "string" && taskId.test(value)
}

export function taskKind(id: string): string {
  return id.slice(id.indexOf("#") + 1)
}

export function readPlan(output: string): Plan {
  const [install, ...rest] = lines(output)
  const checks = rest.map((line) => line.startsWith("check ") ? line.slice(6) : "")
  if ((install !== "install true" && install !== "install false") || !checks.every(isRootCheckId) ||
      !unique(checks) || (install === "install false" && checks.length !== 0)) {
    throw new Error("invalid affected install or root-check plan")
  }
  return { install: install === "install true", checks }
}

export function readTasks(output: string, checks: readonly RootCheckId[]): readonly string[] {
  const entries = lines(output)
  const tasks = entries.filter((entry) => entry.startsWith("task ")).map((entry) => entry.slice(5))
  if (!unique(tasks) || !tasks.every(isTaskId) ||
      JSON.stringify(entries) !== JSON.stringify([
        ...tasks.map((id) => `task ${id}`), ...checks.map((id) => `check ${id}`),
      ])) {
    throw new Error("invalid affected task plan or inconsistent root checks")
  }
  return tasks
}

export function readBrowserMatrix(output: string): readonly BrowserGroup[] {
  const matrix: unknown = JSON.parse(output)
  if (!isObject(matrix) || !("include" in matrix) || Object.keys(matrix).length !== 1 ||
      !Array.isArray(matrix.include) || matrix.include.length > maxBrowserGroups) {
    throw new Error("invalid browser matrix")
  }
  const groups = matrix.include.map((entry: unknown, index: number): BrowserGroup => {
    if (!isObject(entry) || Object.keys(entry).length !== 3 ||
        !("id" in entry) || entry.id !== index + 1 ||
        !("suites" in entry) || typeof entry.suites !== "string" ||
        !("prerequisites" in entry) || typeof entry.prerequisites !== "string") {
      throw new Error("invalid browser group")
    }
    const suites = entry.suites.split(" ")
    const prerequisites = entry.prerequisites === "" ? [] : entry.prerequisites.split(" ")
    if (!suites.every((suite) => suiteName.test(suite)) ||
        !prerequisites.every((id) => isTaskId(id) && taskKind(id) === "build") ||
        JSON.stringify(prerequisites) !== JSON.stringify([...new Set(prerequisites)].sort())) {
      throw new Error("invalid browser suite or prerequisite")
    }
    return { id: index + 1, suites, prerequisites }
  })
  const all = groups.flatMap(({ suites }) => suites)
  if (!unique(all)) throw new Error("duplicate browser suite")
  // The planner deals sorted suites round robin, so reading the groups back the same way must give the sorted list.
  const dealt = all.map((_, index) => groups[index % groups.length]?.suites[Math.floor(index / groups.length)])
  if (groups.length !== Math.min(maxBrowserGroups, all.length) || JSON.stringify(dealt) !== JSON.stringify([...all].sort()) ||
      groups.some(({ suites }, index) => suites.length !== Math.ceil((all.length - index) / groups.length))) {
    throw new Error("unbalanced browser groups")
  }
  return groups
}

export function strings(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
}

function readTask(value: unknown): TurboTask {
  if (!isObject(value) || !("taskId" in value) || !isTaskId(value.taskId) ||
      !("hash" in value) || typeof value.hash !== "string" || !/^[0-9a-f]{16,}$/u.test(value.hash) ||
      !("directory" in value) || typeof value.directory !== "string" ||
      !("outputs" in value) || !(value.outputs === null || strings(value.outputs)) ||
      !("dependencies" in value) || !strings(value.dependencies) || !value.dependencies.every(isTaskId)) {
    throw new Error("invalid Turbo task entry")
  }
  return { taskId: value.taskId, hash: value.hash, directory: value.directory,
    outputs: value.outputs ?? [], dependencies: value.dependencies }
}

function readTurbo(output: string): { readonly turboVersion: string; readonly entries: readonly unknown[] } {
  const parsed: unknown = JSON.parse(output)
  if (!isObject(parsed) || !("turboVersion" in parsed) || typeof parsed.turboVersion !== "string" ||
      !("tasks" in parsed) || !Array.isArray(parsed.tasks)) {
    throw new Error("invalid Turbo run output")
  }
  return { turboVersion: parsed.turboVersion, entries: parsed.tasks }
}

function exactly(tasks: readonly TurboTask[], expected: readonly string[], what: string): void {
  const ids = tasks.map(({ taskId }) => taskId)
  if (!unique(ids) || JSON.stringify([...ids].sort()) !== JSON.stringify([...expected].sort())) {
    throw new Error(`${what} differs from the plan: expected ${[...expected].sort().join(" ") || "none"}, got ${[...ids].sort().join(" ") || "none"}`)
  }
}

// Extra tasks are accepted only as builds that a requested task depends on.
function verifyClosure(tasks: readonly TurboTask[], requested: readonly string[]): void {
  const ids = new Set(tasks.map(({ taskId }) => taskId))
  if (!unique(tasks.map(({ taskId }) => taskId)) || !requested.every((id) => ids.has(id)) ||
      !tasks.every(({ dependencies }) => dependencies.every((id) => ids.has(id)))) {
    throw new Error("Turbo task graph is not closed over the requested tasks")
  }
  const remaining = new Set(ids)
  function visit(id: string) {
    if (!remaining.has(id)) return
    if (visiting.has(id)) throw new Error("cyclic Turbo task graph")
    visiting.add(id)
    for (const dep of tasks.find((task) => task.taskId === id)?.dependencies ?? []) {
      if (taskKind(dep) !== "build") throw new Error("invalid Turbo prerequisite")
      visit(dep)
    }
    remaining.delete(id)
    visiting.delete(id)
  }
  const visiting = new Set<string>()
  requested.forEach(visit)
  if (remaining.size) throw new Error("foreign Turbo task")
}

export function readGraph(output: string, requested: readonly string[]): TurboGraph {
  const { turboVersion, entries } = readTurbo(output)
  const tasks = entries.map(readTask)
  verifyClosure(tasks, requested)
  return { turboVersion, tasks }
}

function readExecution(output: string, accepted: readonly string[]): TurboSummary {
  const { turboVersion, entries } = readTurbo(output)
  const tasks = entries.map((entry): ExecutedTask => {
    const task = readTask(entry)
    if (!isObject(entry) || !("execution" in entry) || !isObject(entry.execution) ||
        !("exitCode" in entry.execution) || typeof entry.execution.exitCode !== "number" ||
        !("cache" in entry) || !isObject(entry.cache) || !("status" in entry.cache) || typeof entry.cache.status !== "string") {
      throw new Error(`Turbo summary has no execution result for ${task.taskId}`)
    }
    return { ...task, exitCode: entry.execution.exitCode, cache: entry.cache.status }
  })
  const unverified = tasks.find(({ exitCode, cache }) => exitCode !== 0 || !accepted.includes(cache))
  if (unverified) {
    throw new Error(`Turbo did not verify ${unverified.taskId} (exit ${unverified.exitCode}, cache ${unverified.cache})`)
  }
  return { turboVersion, tasks }
}

// A result from the cache counts, because its key covers every input of the task.
export function readSummary(output: string, requested: readonly string[]): TurboSummary {
  const summary = readExecution(output, ["HIT", "MISS"])
  verifyClosure(summary.tasks, requested)
  return summary
}

// The diagnostic run executes everything itself and names each task explicitly.
export function readFreshSummary(output: string, expected: readonly string[]): TurboSummary {
  const summary = readExecution(output, ["MISS"])
  exactly(summary.tasks, expected, "Turbo executed task set")
  return summary
}

export function record(value: unknown): value is Record<string, unknown> {
  return isObject(value) && !Array.isArray(value)
}

export function readBrowserResults(report: unknown, planned: readonly string[], headed: boolean, started = 0,
  shard?: { readonly current: number; readonly total: number; readonly ids: Set<string>; readonly files?: Set<string> },
  workers?: number, files = shard?.files): string[] {
  const root = "/repo/packages/test-kit/browser"
  if (!record(report) || !record(report.config) || report.config.rootDir !== root ||
      !Array.isArray(report.config.projects) || report.config.projects.length !== 1 ||
      !Array.isArray(report.errors) || report.errors.length || !record(report.stats) ||
      typeof report.stats.startTime !== "string" || !(Date.parse(report.stats.startTime) >= started) ||
      report.stats.skipped !== 0 || report.stats.flaky !== 0 || report.stats.unexpected !== 0) {
    throw new Error("invalid Playwright report or unsuccessful run")
  }
  if (workers !== undefined && report.config.workers !== workers) {
    throw new Error("Playwright worker count differs from plan")
  }
  if (shard && (!record(report.config.shard) || report.config.shard.current !== shard.current ||
      report.config.shard.total !== shard.total)) {
    throw new Error("Playwright shard differs from plan")
  }
  const project: unknown = report.config.projects[0]
  if (!record(project) || project.testDir !== root || project.repeatEach !== 1 || project.retries !== 0) {
    throw new Error("invalid Playwright project")
  }
  const ids = new Set<string>()
  const observed = new Set<string>()
  let capture = false
  function visit(suites: unknown): void {
    if (!Array.isArray(suites)) throw new Error("invalid Playwright suites")
    for (const suite of suites) {
      if (!record(suite) || !Array.isArray(suite.specs)) throw new Error("invalid Playwright suite")
      if (suite.suites !== undefined) visit(suite.suites)
      for (const spec of suite.specs) {
        if (!record(spec) || typeof spec.id !== "string" || !spec.id || ids.has(spec.id) || shard?.ids.has(spec.id) ||
            typeof spec.file !== "string" || !spec.file.endsWith(".ts") || spec.file.includes("\\") ||
            typeof spec.title !== "string" || !spec.title || spec.ok !== true ||
            !Array.isArray(spec.tests) || spec.tests.length !== 1) throw new Error("invalid or duplicate Playwright spec")
        const parts = spec.file.split("/")
        const owner = parts[0]
        if (!owner || parts.length < 2 || !planned.includes(owner) ||
            parts.some((part) => !part || part === "." || part === "..")) throw new Error("foreign Playwright file")
        const test: unknown = spec.tests[0]
        if (!record(test) || test.expectedStatus !== "passed" || test.status !== "expected" ||
            !Array.isArray(test.results) || test.results.length !== 1) throw new Error("invalid Playwright test")
        const result: unknown = test.results[0]
        if (!record(result) || result.status !== "passed" || result.retry !== 0 || result.error !== undefined ||
            !Array.isArray(result.errors) || result.errors.length) throw new Error("missing passing Playwright result")
        if (spec.file === "ci-browser-smoke/extension.SPEC.ts" &&
            spec.title === "the headed MV3 worker captures the reference colours and returns the request ID") capture = true
        files?.add(spec.file)
        ids.add(spec.id)
        observed.add(owner)
      }
    }
  }
  visit(report.suites)
  if (report.stats.expected !== ids.size || capture !== headed || observed.size !== planned.length) {
    throw new Error("Playwright execution differs from the plan")
  }
  if (shard) for (const id of ids) shard.ids.add(id)
  return [...observed].sort()
}

export interface TestFile {
  readonly file: string
  readonly owner: string
  readonly reasons: readonly string[]
  readonly historical?: readonly string[]
}

export function readSelection(output: string, initial: readonly RootCheckId[], base: string, head: string) {
  const [first, ...rest] = lines(output)
  if (!first?.startsWith("selection ")) throw new Error("Missing test selection")
  const data: unknown = JSON.parse(first.slice(10))
  if (!record(data) || data.base !== base || data.head !== head || !Array.isArray(data.files)) {
    throw new Error("Invalid test selection revisions")
  }
  const files = data.files.map((item: unknown): TestFile => {
    if (!record(item) || typeof item.file !== "string" ||
      !/^(?:apps|packages)\/[\w-]+\/(?:[\w.-]+\/)*[\w.-]+\.(test|spec)\.[cm]?[jt]sx?$/u.test(item.file) ||
      item.file.split("/").some(part => part === "." || part === "..") ||
      !strings(item.reasons) || !item.reasons.length || typeof item.owner !== "string" ||
      (plannerTest(item.file) ? item.owner !== ids.affected
        : !isTaskId(item.owner) || item.owner.split("/").at(-1) !== item.file.split("/")[1] + "#test")) {
      throw new Error("Invalid test selection entry")
    }
    const { reasons, historical } = item
    if (historical !== undefined && (!strings(historical) || !historical.length ||
      !unique(historical) || historical.some(path => !reasons.includes(path)))) {
      throw new Error("Invalid historical test inputs")
    }
    return { file: item.file, owner: item.owner, reasons, ...(historical ? { historical } : {}) }
  })
  const owners = new Set(files.map(item => item.owner))
  const checks: RootCheckId[] = initial.filter(check => check !== ids.affected)
  if (owners.delete(ids.affected)) checks.push(ids.affected)
  const tasks = readTasks(rest.join("\n"), checks)
  if (!unique(files.map(item => item.file)) ||
    !isSameSet([...owners], tasks.filter(id => taskKind(id) === "test"))) throw new Error("Inconsistent test owners")
  return { tasks, checks, files }
}

function isSameSet(a: readonly string[], b: readonly string[]) {
  return unique(a) && unique(b) && a.length === b.length && a.every(item => b.includes(item))
}

export function verifyTests(report: unknown, root: string, expected: readonly string[]): string[] {
  if (!record(report) || report.success !== true || !Array.isArray(report.testResults) || !expected.length) {
    throw new Error("Missing successful Vitest report")
  }
  const actual = report.testResults.map((item: unknown) => {
    if (!record(item) || typeof item.name !== "string" || !item.name.startsWith(root + "/") ||
      item.status !== "passed" || !Array.isArray(item.assertionResults) || !item.assertionResults.length ||
      !item.assertionResults.every((assertion: unknown) => record(assertion) && assertion.status === "passed")) {
      throw new Error("Invalid Vitest file result")
    }
    return item.name.slice(root.length + 1)
  })
  if (!isSameSet(actual, expected)) throw new Error("Vitest execution differs from plan: " + JSON.stringify({ expected, actual }))
  return actual
}
