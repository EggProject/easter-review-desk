import { execFileSync } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { changedFiles } from "../affected/git-range.mts"
import { browserFiles, hostedBrowserMatrix } from "../affected/hosted-browser.ts"
import { browserPlan, browserReasons, taskPrefix } from "../affected/browser-plan.ts"
import { rootTask } from "../affected/root-checks.ts"
import { verifyBrowser } from "../affected/verify-browser.ts"
import { browserReport, reuseVariable } from "../../../scripts/browser/shared-results.ts"
import { priorConfig, turboConfig } from "../affected/turbo-inputs.ts"
import { prepareTests, testEnvironment, type PreparedTests } from "../affected/vitest-plan.ts"
import { readBrowserMatrix, readPlan, readSelection, readSummary, record, taskKind, verifyTests, type ExecutedTask } from "../commits/local-ci-plan.ts"
import { checks, ci, planner } from "../config.ts"
import { readEntries, uncoveredFiles, undeclaredFiles } from "./task-inputs.ts"

export const cacheLists = { used: ".turbo/cache-used.txt", created: ".turbo/cache-created.txt" } as const

type Run = (command: string, args: string[], environment: Record<string, string>) => void

// The build machine shares the browser suites of this platform. The name is part of their key.
export const sharedPlatform = { REVIEW_DESK_VERIFIED_INSTALL: "linux/amd64" } as const

export function cachedTasks(graph: unknown, ids: readonly string[]) {
  if (!record(graph) || !record(graph.tasks)) throw new Error(planner.graph + " has no task list")
  const definitions = graph.tasks
  return ids.filter(id => {
    const definition = definitions[id]
    return !record(definition) || definition.cache !== false
  })
}

// Every selected suite without a verified shared result gets a browser job.
export function remainingSuites(suites: readonly string[], reused: readonly string[]) {
  if (reused.some(suite => !suites.includes(suite))) throw new Error("A shared suite is not selected: " + reused.join(" "))
  return suites.filter(suite => !reused.includes(suite))
}

export function verifySharedSuite(root: string, suite: string) {
  const report: unknown = JSON.parse(readFileSync(join(root, browserReport(suite)), "utf8"))
  // The build machine has its own number of processors.
  const workers = record(report) && record(report.config) ? Number(report.config.workers) : 0
  verifyBrowser(report, [suite], workers)
}

// A result from the cache names the files in the checkout where its tests ran.
export function reportRoot(report: unknown, planned: readonly string[]) {
  const first: unknown = record(report) && Array.isArray(report.testResults) ? report.testResults[0] : undefined
  const name = record(first) && typeof first.name === "string" ? first.name : ""
  const file = planned.find(path => name.endsWith("/" + path))
  if (!file) throw new Error("The Vitest report names no planned file first: " + name)
  return name.slice(0, -file.length - 1)
}

// Returns the given browser suites whose verified result came from the cache.
export function runGates(root: string, selection: ReturnType<typeof readSelection>, run: Run, suites: readonly string[] = []): string[] {
  const { tasks, files } = selection
  const configs = mkdtempSync(join(tmpdir(), "review-desk-gates-"))
  const runs = join(root, ".turbo/runs")
  function summaries() {
    return existsSync(runs) ? readdirSync(runs).filter(name => name.endsWith(".json")) : []
  }
  // The workflow hands exactly these files to the next jobs. An uncached task leaves none.
  function listEntries(list: string, results: readonly ExecutedTask[]) {
    const folder = ".turbo/cache"
    const names = existsSync(join(root, folder)) ? readdirSync(join(root, folder)) : []
    const entries = names.filter(name => results.some(task => name.startsWith(task.hash)))
    appendFileSync(join(root, list), entries.map(name => folder + "/" + name + "\n").join(""))
  }
  // A changed file that selects a test must also change the key of its task, or the cache could answer with an old result.
  function verifyInputs(summary: string) {
    const entries = readEntries(summary)
    for (const task of entries) {
      // Turbo puts the packages that a task resolves from the lockfile into the key itself.
      // A moved test or a retired workspace import carries its former
      // reasons for selection. Only current inputs belong to the key.
      const owner = task.taskId === rootTask(checks.affected) ? checks.affected : task.taskId
      const changed = files.filter(item => item.owner === owner)
        .flatMap(item => item.reasons.filter(path => !item.historical?.includes(path) && path !== planner.lockfile))
      const deleted = changed.filter(path => !existsSync(join(root, path)))
      const missing = uncoveredFiles(entries, task, changed.filter(path => !deleted.includes(path)))
      // An executed task ran without the deleted file. A cached result may come from a run that still read it.
      if (deleted.length && task.cache.status === "HIT") missing.push(...undeclaredFiles(turboConfig(root), entries, task, deleted))
      if (missing.length) throw new Error(`Add to the inputs of ${task.taskId} in ${planner.graph}: ${missing.join(" ")}`)
    }
  }
  function turbo(ids: string[], tests: PreparedTests[] = [], options: string[] = [], environment: Record<string, string> = {}): readonly ExecutedTask[] {
    if (!ids.length) return []
    const before = new Set(summaries())
    // The workflow names the caches in TURBO_CACHE, which a --cache option would override.
    // Turbo leaves a dependency outside the call out of the key under --only, so its change would return a stale result.
    run(ci.bunx, ["turbo", "run", ...ids, ...options, "--summarize"], { ...testEnvironment(configs, tests), ...environment })
    const created = summaries().filter(name => !before.has(name))
    const [summary] = created
    if (!summary || created.length !== 1) throw new Error("Expected one new Turbo summary")
    const output = readFileSync(join(runs, summary), "utf8")
    const result = readSummary(output, ids)
    verifyInputs(output)
    // A suite without a stored result has not run, so no other run may take that entry.
    const tasks = result.tasks.filter(task => !task.taskId.startsWith(taskPrefix) || task.cache === "HIT")
    listEntries(cacheLists.used, tasks)
    // The GitHub cache does not hold a result that only the remote cache had, and runs without secrets need it there.
    const remote = new Set(readEntries(output).filter(task => "source" in task.cache && task.cache.source === "REMOTE")
      .map(task => task.taskId))
    listEntries(cacheLists.created, tasks.filter(task => task.cache === "MISS" || remote.has(task.taskId)))
    console.log("Verified Turbo tasks", JSON.stringify(result.tasks.map(task => task.taskId + " " + task.cache)))
    return result.tasks
  }
  function reusable(suite: string, tasks: readonly ExecutedTask[]) {
    if (tasks.find(task => task.taskId === taskPrefix + suite)?.cache !== "HIT") return false
    try {
      verifySharedSuite(root, suite)
      return true
    } catch (error) {
      console.log(`The shared result of ${suite} is not valid, so its own job runs it:`, String(error))
      return false
    }
  }
  function prepare(owner: string) {
    const expected = files.filter(item => item.owner === owner).map(item => item.file)
    const tests = prepareTests(root, configs, expected)
    return {
      tests,
      verify() {
        for (const { output, files: planned } of tests.runs) {
          const report: unknown = JSON.parse(readFileSync(output, "utf8"))
          console.log("Verified Vitest files", owner, JSON.stringify(verifyTests(report, reportRoot(report, planned), planned)))
        }
      },
    }
  }

  try {
    const built = turbo([...tasks.filter(id => taskKind(id) === "build"), ...suites.map(suite => taskPrefix + suite)], [], [],
      suites.length ? { ...sharedPlatform, [reuseVariable]: "1" } : {})
    const prepared = tasks.filter(id => taskKind(id) === "test").map(prepare)
    turbo(tasks.filter(id => taskKind(id) !== "build"), prepared.map(({ tests }) => tests))
    for (const { verify } of prepared) verify()
    if (selection.checks.length) {
      const planned = selection.checks.includes(checks.affected) ? prepare(checks.affected) : undefined
      // Each of them already uses every processor.
      turbo(selection.checks.map(rootTask), planned ? [planned.tests] : [], ["--concurrency=1"])
      planned?.verify()
      console.log("Verified root checks", JSON.stringify(selection.checks))
    }
    return suites.filter(suite => reusable(suite, built))
  } finally {
    rmSync(configs, { recursive: true, force: true })
  }
}

export function verifyInstalledPlan(initial: string, matrix: string, expected: ReturnType<typeof browserPlan>) {
  const plan = readPlan(initial)
  if (!plan.install) throw new Error("Expected an installation plan")
  readBrowserMatrix(matrix)
  if (matrix !== JSON.stringify(expected)) throw new Error("Browser groups differ from the plan")
  return plan
}

type Selection = ReturnType<typeof readSelection>

export function partition(selection: Selection) {
  const { tasks, checks: rootChecks, files } = selection
  const build: Selection = { tasks: tasks.filter(id => taskKind(id) === "build"), checks: [], files: [] }
  const groups = new Map<string, Selection>()
  for (const task of tasks) {
    const kind = taskKind(task)
    if (kind === "build") continue
    const key = kind === "test" ? task : kind
    const previous = groups.get(key)
    groups.set(key, { tasks: [...(previous?.tasks ?? []), task], checks: [], files: files.filter(file => file.owner === task) })
  }
  if (rootChecks.length) {
    groups.set("root", { tasks: [], checks: rootChecks, files: files.filter(file => file.owner === checks.affected) })
  }
  const limit = planner.maxHostedVerificationGroups
  if (groups.size <= limit) return { build, groups: [...groups.values()] }

  // Keep the root checks, lint and type checking separate. Distribute
  // whole test tasks by file count, largest first, across the other jobs.
  const fixed: Selection[] = []
  const tests: Selection[] = []
  for (const [key, group] of groups) {
    if (taskKind(key) === "test") tests.push(group)
    else fixed.push(group)
  }
  const available = limit - fixed.length
  if (available < 1) throw new Error("No hosted job available for package tests")
  tests.sort((left, right) => right.files.length - left.files.length)
  const jobs = tests.slice(0, available)
  for (const owner of tests.slice(available)) {
    const job = jobs.reduce((left, right) => left.files.length <= right.files.length ? left : right)
    job.tasks = [...job.tasks, ...owner.tasks]
    job.files.push(...owner.files)
  }
  return { build, groups: [...fixed, ...jobs] }
}

if (import.meta.main) {
  const { TURBO_SCM_BASE: base, TURBO_SCM_HEAD: head, AFFECTED_PLAN: initial, BROWSER_MATRIX: matrix, GITHUB_OUTPUT: results } = process.env
  if (!base || !head || !initial || !results) throw new Error("Missing GitHub Actions plan")
  const root = realpathSync(process.cwd())
  const path = join(root, ".turbo", "selection.txt")
  const run: Run = (command, args, environment) => {
    execFileSync(command, args, { stdio: "inherit", env: { ...process.env, ...environment } })
  }
  const [operation, index] = process.argv.slice(2)
  if (operation === "build" && matrix) {
    const plan = verifyInstalledPlan(initial, matrix, browserPlan(root, base, head))
    const output = execFileSync(ci.root.bun, ["run", ci.controller.scripts + "/affected/select.ts", planner.selectionFlag, base, head],
      { encoding: "utf8", maxBuffer: planner.maxBufferBytes, stdio: ["ignore", "pipe", "inherit"] })
    const selection = readSelection(output, plan.checks, base, head)
    const { build, groups } = partition(selection)
    console.log("Affected selection", JSON.stringify({ base, head, tasks: selection.tasks, checks: selection.checks, files: selection.files.map(item => item.file) }))
    const suites = readBrowserMatrix(matrix).flatMap(group => group.suites)
    for (const file of selection.files) console.log("Selected test inputs", JSON.stringify(file))
    const graph = turboConfig(root)
    const changed = changedFiles(root, { base, head })
    const prior = changed.includes(planner.graph) && suites.length ? priorConfig(root, base) : graph
    for (const suite of suites) {
      const owner = taskPrefix + suite
      const reasons = browserReasons(owner, changed, graph, prior)
      console.log("Selected browser inputs", JSON.stringify({ owner, files: browserFiles([suite]), reasons }))
    }
    const cached = cachedTasks(graph, suites.map(suite => taskPrefix + suite)).map(id => id.slice(taskPrefix.length))
    const reused = runGates(root, build, run, cached)
    console.log("Browser suites from the shared cache", JSON.stringify(reused))
    const browser = hostedBrowserMatrix(remainingSuites(suites, reused))
    console.log("Hosted browser matrix", JSON.stringify(browser))
    appendFileSync(results, "browser=" + JSON.stringify(browser) + "\nbrowserCount=" + String(browser.include.length) + "\n")
    mkdirSync(join(root, ".turbo"), { recursive: true })
    writeFileSync(path, output, { flag: "wx" })
    const ids = groups.map((group, position) => {
      console.log("Verification group", position + 1, JSON.stringify([...group.tasks, ...group.checks]))
      return position + 1
    })
    appendFileSync(results, "groups=" + JSON.stringify(ids) + "\ncount=" + String(ids.length) + "\n")
  } else if (operation === "verify" && index && /^[1-9]\d*$/u.test(index)) {
    const data = readSelection(readFileSync(path, "utf8"), readPlan(initial).checks, base, head)
    const group = partition(data).groups[Number(index) - 1]
    if (!group) throw new Error("Invalid verification group")
    runGates(root, group, run)
  } else throw new Error("Expected build or verify with a group number")
}
