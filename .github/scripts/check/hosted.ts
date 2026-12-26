import { execFileSync } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { hostedBrowserMatrix } from "../affected/hosted-browser.ts"
import { browserPlan } from "../affected/browser-plan.ts"
import { turboConfig } from "../affected/turbo-inputs.ts"
import { prepareTests, testEnvironment, type PreparedTests } from "../affected/vitest-plan.ts"
import { readBrowserMatrix, readPlan, readSelection, readSummary, record, taskKind, verifyTests, type ExecutedTask } from "../commits/local-ci-plan.ts"
import { checks, ci, planner } from "../config.ts"
import { readEntries, uncoveredFiles, undeclaredFiles } from "./task-inputs.ts"

export const cacheLists = { used: ".turbo/cache-used.txt", created: ".turbo/cache-created.txt" } as const

type Run = (command: string, args: string[], environment: Record<string, string>) => void

// The root checks run no Turbo task of the selection, so the remote cache settings of their step are not for them.
const noRemoteCache = { TURBO_API: "", TURBO_TEAM: "", TURBO_TOKEN: "", TURBO_REMOTE_CACHE_SIGNATURE_KEY: "" }

// A result from the cache names the files in the checkout where its tests ran.
export function reportRoot(report: unknown, planned: readonly string[]) {
  const first: unknown = record(report) && Array.isArray(report.testResults) ? report.testResults[0] : undefined
  const name = record(first) && typeof first.name === "string" ? first.name : ""
  const file = planned.find(path => name.endsWith("/" + path))
  if (!file) throw new Error("The Vitest report names no planned file first: " + name)
  return name.slice(0, -file.length - 1)
}

export function runGates(root: string, selection: ReturnType<typeof readSelection>, run: Run) {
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
      const changed = files.filter(item => item.owner === task.taskId).flatMap(item => item.reasons).filter(path => path !== planner.lockfile)
      const deleted = changed.filter(path => !existsSync(join(root, path)))
      const missing = uncoveredFiles(entries, task, changed.filter(path => !deleted.includes(path)))
      // An executed task ran without the deleted file. A cached result may come from a run that still read it.
      if (deleted.length && task.cache.status === "HIT") missing.push(...undeclaredFiles(turboConfig(root), entries, task, deleted))
      if (missing.length) throw new Error(`Add to the inputs of ${task.taskId} in ${planner.graph}: ${missing.join(" ")}`)
    }
  }
  function turbo(ids: string[], tests: PreparedTests[] = []) {
    if (!ids.length) return
    const before = new Set(summaries())
    // The workflow names the caches in TURBO_CACHE, which a --cache option would override.
    // Turbo leaves a dependency outside the call out of the key under --only, so its change would return a stale result.
    run(ci.bunx, ["turbo", "run", ...ids, "--summarize"], testEnvironment(configs, tests))
    const created = summaries().filter(name => !before.has(name))
    const [summary] = created
    if (!summary || created.length !== 1) throw new Error("Expected one new Turbo summary")
    const output = readFileSync(join(runs, summary), "utf8")
    const result = readSummary(output, ids)
    verifyInputs(output)
    listEntries(cacheLists.used, result.tasks)
    // The GitHub cache does not hold a result that only the remote cache had, and runs without secrets need it there.
    const remote = new Set(readEntries(output).filter(task => "source" in task.cache && task.cache.source === "REMOTE")
      .map(task => task.taskId))
    listEntries(cacheLists.created, result.tasks.filter(task => task.cache === "MISS" || remote.has(task.taskId)))
    console.log("Verified Turbo tasks", JSON.stringify(result.tasks.map(task => task.taskId + " " + task.cache)))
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
    turbo(tasks.filter(id => taskKind(id) === "build"))
    const prepared = tasks.filter(id => taskKind(id) === "test").map(prepare)
    turbo(tasks.filter(id => taskKind(id) !== "build"), prepared.map(({ tests }) => tests))
    for (const { verify } of prepared) verify()
    // The test-kit package and the planner share a config name, but never a file list.
    if (selection.checks.length) {
      const planned = selection.checks.includes(checks.affected) ? prepare(checks.affected) : undefined
      run(ci.root.bun, ["run", ci.controller.scripts + "/check/run.ts", ...selection.checks],
        { ...testEnvironment(configs, planned ? [planned.tests] : []), ...noRemoteCache })
      planned?.verify()
      console.log("Verified root checks", JSON.stringify(selection.checks))
    }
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
  return { build, groups: [...groups.values()] }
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
    runGates(root, build, run)
    const browser = hostedBrowserMatrix(readBrowserMatrix(matrix).flatMap(group => group.suites))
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
