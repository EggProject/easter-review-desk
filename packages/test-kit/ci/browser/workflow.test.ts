import { browserFiles, distributeBrowserFiles } from "../../../../.github/scripts/affected/hosted-browser.ts"
import { verifyBrowser } from "../../../../.github/scripts/affected/verify-browser.ts"
import { planner } from "../../../../.github/scripts/config.ts"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { promisify } from "node:util"
import { execFile, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { beforeAll, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { browserPlan } from "../../../../.github/scripts/affected/browser-plan.ts"
import { changedFiles } from "../../../../.github/scripts/affected/git-range.mts"
import { isTurboRootInput } from "../../../../.github/scripts/affected/turbo-inputs.ts"
import { affectedTasks, selectedTasks, taskGraph } from "../../../../.github/scripts/affected/turbo-tasks.ts"
import { affected, graph } from "@easter-review-desk/browser-inputs/mock-tasks"
import { select, withFixtureEffect, workspaceRoot, type Fixture } from "@easter-review-desk/planner-tests/fixture"
import { browserSuites } from "@easter-review-desk/browser-inputs/suites"
import manifest from "../../../../package.json" with { type: "json" }
import turbo from "../../../../turbo.json" with { type: "json" }

vi.mock(import("../../../../.github/scripts/affected/turbo-tasks.ts"))

const workflow = new URL("../../../../.github/workflows/ci.yml", import.meta.url)
const testKit = new URL("../../", import.meta.url)
const playwright = createRequire(import.meta.url).resolve("@playwright/test/cli")
const capture = /^  ci-browser-smoke\/extension\.SPEC\.ts:\d+:\d+ › the headed MV3 worker captures the reference colours and returns the request ID$/

function listedTests(output: string): string[] {
  return output.split("\n").filter((line) => /^  .+:\d+:\d+ › /.test(line))
}

function workflowStep(id: string): string {
  const pattern = new RegExp(`^        id: ${id}\\n(?:^ {8,}.*\\n)*?^        run: \\|\\n((?:^ {10,}.*\\n)+)`, "m")
  const script = readFileSync(workflow, "utf8").match(pattern)?.[1]
  if (script === undefined) throw new Error(`Missing run script for ${id}`)
  return script
}

function runWorkflow(args: readonly string[], cwd: string, env: NodeJS.ProcessEnv) {
  const result = spawnSync("bash", args, { cwd, env, encoding: "utf8", shell: false })
  if (result.error) throw result.error
  return result
}

const suites = browserSuites()
const groupCount = Math.min(planner.maxBrowserGroups, suites.length)
const groups = Array.from({ length: groupCount }, (_, index) => ({
  index, tasks: suites.filter((_, position) => position % groupCount === index),
}))

it.effect("includes the headed capture suite in browser discovery", () => Effect.sync(() => {
  expect(suites).toContain("ci-browser-smoke")
}))

// The workflow sends the first suite as the feature and every other suite as a filter.
function browserArguments(tasks: readonly string[], list = "selected.txt") {
  const command = spawnSync("bash", ["-e", "-o", "pipefail", "-c", `
    bun() { printf '%s\\n' "$@"; }
    ${workflowStep("run_browser")}
  `], { encoding: "utf8", env: { ...process.env, BROWSER_TASKS: tasks.join(" "), BROWSER_LIST: list, BROWSER_WORKERS: "2" } })
  expect(command.status, command.stderr).toBe(0)
  const [run, browser, feature, ...rest] = command.stdout.trimEnd().split("\n")
  expect([run, browser, feature]).toEqual(["run", "browser", tasks[0]])
  return [`browser/${String(feature)}`, ...rest]
}

async function list(folder: string, label: string, args: string[]) {
  const file = join(folder, label)
  // A file preserves the final line even if the CLI exits with pending pipe writes.
  await promisify(execFile)("bash", ["-e", "-c",
    'exec bun --bun "$PLAYWRIGHT_CLI" test --list "$@" > "$LISTING"', label, ...args], {
    cwd: testKit, env: { ...process.env, LISTING: file, PLAYWRIGHT_CLI: playwright, PLAYWRIGHT_JSON_OUTPUT_FILE: file + ".json" },
  })
  const output = readFileSync(file, "utf8")
  const tests = listedTests(output)
  expect(output.trimEnd().split("\n").at(-1)).toMatch(new RegExp(`^Total: ${String(tests.length)} tests in [0-9]+ files$`))
  return tests
}

function passingReport(entries: string[]) {
  const rootDir = "/repo/packages/test-kit/browser"
  const specs = entries.map(line => ({
    id: line, ok: true, file: line.trim().split(":")[0], title: line.split(" › ").at(-1),
    tests: [{ status: "expected", expectedStatus: "passed", results: [{ status: "passed", retry: 0, errors: [] }] }],
  }))
  return {
    config: { rootDir, workers: 2, projects: [{ testDir: rootDir, repeatEach: 1, retries: 0 }] },
    errors: [], stats: { startTime: "2026-01-01T00:00:00Z", expected: specs.length, unexpected: 0, skipped: 0, flaky: 0 },
    suites: [{ specs }],
  }
}

describe("hosted browser selection", () => {
  let local: string[]
  let ci: string[]
  let options: string[]
  // Collect each real spec once per mode. Each group must produce the same options.
  beforeAll(() => Effect.gen(function* () {
    const folder = yield* tempFolder
    const selected = join(folder, "selected.txt")
    writeFileSync(selected, browserFiles(suites).join("\n"))
    const args = browserArguments(suites, selected)
    options = [...args.slice(suites.length, -1), "selected.txt"]
    const lists = yield* Effect.promise(() => Promise.all([
      list(folder, "local", suites.map(task => `browser/${task}/`)),
      list(folder, "ci", args),
    ]))
    local = lists[0]
    ci = lists[1]
  }))

  it.effect("runs the complete registry including the headed MV3 capture", () => Effect.sync(() => {
    expect(local.filter(line => capture.test(line))).toHaveLength(1)
    expect(ci).toEqual(local)
  }))

  it.effect.each(groups)("verifies every selected suite and file in browser group $index", ({ tasks }) =>
    Effect.sync(() => {
      const [first, ...others] = tasks
      expect(browserArguments(tasks)).toEqual([
        `browser/${String(first)}`, ...others.map(task => `browser/${task}/`), ...options,
      ])
      for (const task of tasks) expect(local.some(line => line.startsWith("  " + task + "/")), task).toBe(true)
      const selected = (line: string) => tasks.some(task => line.startsWith("  " + task + "/"))
      const entries = local.filter(selected)
      expect(entries.filter(line => capture.test(line))).toHaveLength(tasks.includes("ci-browser-smoke") ? 1 : 0)
      expect(ci.filter(selected)).toEqual(entries)
      expect(verifyBrowser(passingReport(entries), tasks, 2)).toEqual(tasks)
    }))

  it.effect("assigns every selected file once and verifies each job against its file list and count", () => Effect.sync(() => {
    const paths = browserFiles(suites)
    const listing = [...local, `Total: ${String(local.length)} tests in ${String(paths.length)} files`].join("\n")
    const jobs = distributeBrowserFiles(suites, listing)
    expect(jobs.flatMap(job => job.files).sort()).toEqual(paths.sort())
    expect(jobs.filter(job => job.suites.split(" ").includes("ci-browser-smoke"))).toHaveLength(1)
    expect(jobs.length).toBeLessThanOrEqual(planner.maxHostedBrowserGroups)
    expect(() => distributeBrowserFiles(suites, listing.slice(0, -3))).toThrow("discovery")
    expect(() => distributeBrowserFiles(["ci-browser-smoke"], listing)).toThrow("discovery")
    for (const job of jobs) {
      const tasks = job.suites.split(" ")
      const entries = local.filter(line => job.files.some(file => line.startsWith("  " + file + ":")))
      const report = passingReport(entries)
      expect(verifyBrowser(report, tasks, 2, job.files, job.tests)).toEqual(tasks)
      expect(() => verifyBrowser(report, tasks, 2, job.files, job.tests + 1)).toThrow("count")
      expect(() => verifyBrowser(report, tasks, 2, job.files.slice(1), job.tests)).toThrow("files differ")
    }
  }))

  it.effect("the workflow fails on a missing or skipped Playwright report", () => Effect.gen(function* () {
    const folder = yield* tempFolder
    const smoke = passingReport(ci.filter(line => line.startsWith("  ci-browser-smoke/")))
    const results = join(folder, "browser-results")
    mkdirSync(results)
    writeFileSync(join(results, "selected.txt"), browserFiles(["ci-browser-smoke"]).join("\n"))
    const verify = () => spawnSync("bash", ["-e", "-o", "pipefail", "-c", `
      bun() { command bun "$WORKSPACE/$1" "\${@:2}"; }
      ${workflowStep("verify_browser")}
    `], {
      cwd: folder, encoding: "utf8",
      env: { ...process.env, WORKSPACE: workspaceRoot, BROWSER_TESTS: String(smoke.stats.expected), BROWSER_TASKS: "ci-browser-smoke", BROWSER_WORKERS: "2" },
    })
    expect(verify().status).toBe(1)
    writeFileSync(join(results, "playwright.json"), JSON.stringify(smoke))
    const passed = verify()
    expect(passed.status, passed.stderr).toBe(0)
    smoke.stats.skipped++
    writeFileSync(join(results, "playwright.json"), JSON.stringify(smoke))
    const skipped = verify()
    expect(skipped.status).toBe(1)
    expect(skipped.stderr).toContain("invalid Playwright report")
  }))

  it.effect("rejects a missing headed capture, missing suite, missing spec file or a different worker count", () =>
    Effect.sync(() => {
      const tasks = ["ci-browser-smoke"]
      const smoke = ci.filter(line => line.startsWith("  ci-browser-smoke/"))
      expect(() => verifyBrowser(passingReport(smoke.filter(line => !capture.test(line))), tasks, 2)).toThrow("differs")
      expect(() => verifyBrowser(passingReport(smoke), [...tasks, "video-marks"], 2)).toThrow("differs")
      expect(() => verifyBrowser(passingReport(smoke.filter(line => capture.test(line))), tasks, 2)).toThrow("files differ")
      expect(() => verifyBrowser(passingReport(smoke), tasks, 1)).toThrow("worker count")
      expect(() => verifyBrowser(passingReport(smoke), ["video-marks"], 2)).toThrow("foreign")
      expect(() => verifyBrowser(passingReport(smoke), tasks, 0)).toThrow("Invalid browser group")
    }))
})

it.effect("runs one browser command and propagates its failure", () => Effect.sync(() => {
  const result = spawnSync("bash", ["-e", "-o", "pipefail", "-c", `
    bun() {
      printf '%s\\n' "$@"
      return 23
    }
    ${workflowStep("run_browser")}
  `], { encoding: "utf8", env: { ...process.env, BROWSER_TASKS: "image-pair video-marks", BROWSER_LIST: "selected.txt", BROWSER_WORKERS: "2" } })
  expect(result.status).toBe(23)
  expect(result.stdout.trimEnd().split("\n")).toEqual([
    "run", "browser", "image-pair", "browser/video-marks/", "--update-snapshots=none",
    "--trace", "retain-on-failure", "--output", "/repo/browser-results/raw", "--workers=2", "--reporter=list,json", "--test-list", "selected.txt",
  ])
  expect(result.stdout.match(/^run$/gm)).toHaveLength(1)
}))

function resolveRange(fixture: Fixture, event: string, dispatchBase = "", pushBase = "") {
  const output = join(fixture.root, ".git", "range")
  return {
    ...runWorkflow(["-e", "-o", "pipefail", "-c", workflowStep("range")], fixture.root, {
      ...process.env, GITHUB_OUTPUT: output, GITHUB_EVENT_NAME: event, DISPATCH_BASE: dispatchBase, PUSH_BASE: pushBase,
    }),
    output,
  }
}

it.effect("publishes the whole plan and checks the transfer before installation, including an explicit empty matrix", () =>
  withFixtureEffect(fixture => {
    const output = join(fixture.root, ".git", "outputs")
    const base = fixture.head
    fixture.write("scripts/changed.ts", "export {}")
    const head = fixture.commit("change root checks")
    const execute = (step: string, variables: NodeJS.ProcessEnv) => {
      writeFileSync(output, "")
      const result = runWorkflow(["-e", "-o", "pipefail", "-c", `
        bun() { command bun "$WORKSPACE/$2" "\${@:3}"; }
        ${workflowStep(step)}
      `], fixture.root, {
        ...process.env, WORKSPACE: workspaceRoot, GITHUB_OUTPUT: output, BASE: base, MAIN: base, HEAD: head, ...variables,
      })
      return { ...result, output: readFileSync(output, "utf8") }
    }
    const plan = execute("plan", {})
    expect(plan.status, plan.stderr).toBe(0)
    const affected = "install true\ncheck root-typecheck\ncheck root-lint"
    expect(plan.output).toBe(`install=true\nplan<<END_PLAN\n${affected}\nEND_PLAN\n`)
    const group = { id: 1, suites: "ci-browser-smoke", prerequisites: "" }
    const empty = '{"include":[]}'
    const inputs = { INSTALL: "true", AFFECTED_PLAN: affected, BROWSER_MATRIX: JSON.stringify({ include: [group] }) }
    fixture.git("update-ref", "refs/remotes/origin/main", head)
    const result = execute("verify_plan", inputs)
    expect(result.status, result.stderr).toBe(0)
    expect(result.output).toBe("groups=1\n")
    expect(fixture.git("rev-parse", "origin/main")).toBe(base)
    for (const change of [
      { INSTALL: "" }, { INSTALL: "false" }, { INSTALL: "maybe" }, { AFFECTED_PLAN: "" },
      { AFFECTED_PLAN: "install true" }, { BROWSER_MATRIX: "" }, { BROWSER_MATRIX: "{}" },
      { MAIN: "" }, { BASE: "" }, { HEAD: "" }, { HEAD: base }, { BASE: head },
    ]) {
      expect(execute("verify_plan", { ...inputs, ...change }).status, JSON.stringify(change)).not.toBe(0)
    }
    const noInstall = { BASE: head, MAIN: head, INSTALL: "false", AFFECTED_PLAN: "install false", BROWSER_MATRIX: empty }
    const skipped = execute("plan", noInstall)
    expect(skipped.status, skipped.stderr).toBe(0)
    expect(skipped.output).toBe("install=false\nplan<<END_PLAN\ninstall false\nEND_PLAN\n")
    expect(execute("browser", noInstall).output).toBe(`matrix=${empty}\n`)
    const verified = execute("verify_plan", noInstall)
    expect(verified.status, verified.stderr).toBe(0)
    expect(verified.output).toBe("groups=0\n")
    for (const change of [{ INSTALL: "" }, { AFFECTED_PLAN: "" }, { BROWSER_MATRIX: "" }, { BROWSER_MATRIX: inputs.BROWSER_MATRIX }]) {
      expect(execute("verify_plan", { ...noInstall, ...change }).status, JSON.stringify(change)).not.toBe(0)
    }
  }))

it.effect("uses the same main merge base for preplanning, browsers and packages on a stacked pull request", () =>
  withFixtureEffect((fixture) => {
    fixture.write("packages/test-kit/browser/video-marks/from-target.spec.ts", "target input")
    const target = fixture.commit("advance the pull request target")
    fixture.git("checkout", "--detach", fixture.head)
    fixture.write("packages/test-kit/browser/chrome-driver/from-main.spec.ts", "main input")
    const main = fixture.commit("advance main independently")
    fixture.git("update-ref", "refs/remotes/origin/main", main)
    fixture.git("checkout", "--detach", target)
    fixture.write("packages/test-kit/browser/image-pair/nézet.spec.ts", "head input")
    const head = fixture.commit("advance the head independently")

    const range = resolveRange(fixture, "pull_request")
    expect(range.status, range.stderr).toBe(0)
    const published = readFileSync(range.output, "utf8")
    expect(published).toBe(`main=${main}\nbase=${fixture.head}\nhead=${head}\n`)
    const args = published.trimEnd().split("\n").slice(1).map((line) => line.slice(line.indexOf("=") + 1))
    const preplan = select(fixture.root, ["--plan", ...args])
    expect(preplan.status, preplan.stderr).toBe(0)
    expect(preplan.install).toBe("true")
    const [base, tip] = args
    if (!base || !tip) throw new Error("missing published range")
    vi.mocked(selectedTasks).mockImplementation((root, from, to) => {
      const paths = changedFiles(root, { base: from, head: to })
      return paths.some((path) => path.startsWith("packages/test-kit/")) ? ["@easter-review-desk/test-kit#test"] : []
    })
    expect(selectedTasks(fixture.root, base, tip)).toContain("@easter-review-desk/test-kit#test")
    vi.mocked(affectedTasks).mockImplementation((root, from, to, names, only) =>
      affected(names, changedFiles(root, { base: from, head: to }), only))
    vi.mocked(taskGraph).mockImplementation((_root, names) => graph(names))
    expect(browserPlan(fixture.root, base, tip)).toEqual({ include: [
      { id: 1, suites: "image-pair", prerequisites: "@easter-review-desk/test-kit#build" },
      { id: 2, suites: "video-marks", prerequisites: "@easter-review-desk/test-kit#build" },
    ] })
  }))

it.effect("accepts a manual SHA from main history and rejects a SHA from the branch", () =>
  withFixtureEffect((fixture) => {
    fixture.write("README.md", "main")
    const main = fixture.commit("advance main")
    fixture.git("update-ref", "refs/remotes/origin/main", main)
    fixture.git("checkout", "--detach", fixture.head)
    fixture.write("README.md", "branch")
    const head = fixture.commit("advance branch")

    const valid = resolveRange(fixture, "workflow_dispatch", main)
    expect(valid.status, valid.stderr).toBe(0)
    expect(readFileSync(valid.output, "utf8")).toBe(`main=${main}\nbase=${fixture.head}\nhead=${head}\n`)
    const invalid = resolveRange(fixture, "workflow_dispatch", head)
    expect(invalid.status).toBe(1)
    expect(invalid.stderr).toBe("The manual base must be a commit SHA on main history.\n")
  }))

it.effect("compares a push to main with its previous tip and passes the same transfer check", () =>
  withFixtureEffect((fixture) => {
    const before = fixture.head
    fixture.write("scripts/first.ts", "export {}")
    fixture.commit("first merged commit")
    fixture.write("scripts/second.ts", "export {}")
    const head = fixture.commit("second merged commit")
    // The remote main already points at the pushed commit when the run starts.
    fixture.git("update-ref", "refs/remotes/origin/main", head)
    const range = resolveRange(fixture, "push", "", before)
    expect(range.status, range.stderr).toBe(0)
    expect(readFileSync(range.output, "utf8")).toBe(`main=${before}\nbase=${before}\nhead=${head}\n`)

    const output = join(fixture.root, ".git", "outputs")
    const plan = select(fixture.root, ["--plan", before, head])
    expect(plan.install).toBe("true")
    const transfer = runWorkflow(["-e", "-o", "pipefail", "-c", `
      bun() { command bun "$WORKSPACE/$2" "\${@:3}"; }
      ${workflowStep("verify_plan")}
    `], fixture.root, {
      ...process.env, WORKSPACE: workspaceRoot, GITHUB_OUTPUT: output, MAIN: before, BASE: before, HEAD: head,
      INSTALL: "true", AFFECTED_PLAN: plan.stdout.trimEnd(), BROWSER_MATRIX: '{"include":[]}',
    })
    expect(transfer.status, transfer.stderr).toBe(0)
  }))

it.effect("rejects a push whose previous tip is missing, malformed, new or outside the pushed history", () =>
  withFixtureEffect((fixture) => {
    const before = fixture.head
    fixture.write("README.md", "replaced")
    const replaced = fixture.commit("replaced commit")
    fixture.git("checkout", "--detach", before)
    fixture.write("README.md", "pushed")
    const head = fixture.commit("pushed commit")
    fixture.git("update-ref", "refs/remotes/origin/main", head)
    for (const base of ["", "0".repeat(40), "f".repeat(40), before.slice(0, 12), before.toUpperCase() + "0", "main", replaced]) {
      const range = resolveRange(fixture, "push", "", base)
      expect(range.status, base).toBe(1)
      expect(range.stderr, base).toContain("The push base must be a commit SHA that the pushed head contains.\n")
      expect(existsSync(range.output), base).toBe(false)
    }
  }))

function cacheStep(id: string, folder: string, variables: NodeJS.ProcessEnv = {}) {
  const output = join(folder, "outputs")
  writeFileSync(output, "")
  const result = runWorkflow(["-e", "-o", "pipefail", "-c", workflowStep(id)], folder, {
    ...process.env, GITHUB_OUTPUT: output, GITHUB_JOB: "verify_1", RUNNER_TEMP: join(folder, "temporary"), ...variables,
  })
  expect(result.status, result.stderr).toBe(0)
  return readFileSync(output, "utf8")
}

function cacheEntry(folder: string, hash: string, days = 0) {
  mkdirSync(join(folder, ".turbo/cache"), { recursive: true })
  return ["-manifest.json", "-meta.json", ".tar.zst"].map(suffix => {
    const path = join(".turbo/cache", hash + suffix)
    writeFileSync(join(folder, path), hash)
    const time = Date.now() / 1000 - days * 24 * 60 * 60
    utimesSync(join(folder, path), time, time)
    return path
  })
}

it.effect("hands over only the new task results and saves them with the kept ones", () => Effect.gen(function* () {
  const job = yield* tempFolder
  const archives = join(job, "temporary/task-results")
  mkdirSync(archives, { recursive: true })
  writeFileSync(join(job, "turbo.json"), JSON.stringify({ cacheMaxAge: "7d" }))
  expect(cacheStep("new_results", job)).toBe("")
  expect(cacheStep("merge_results", job)).toBe("")

  const created = cacheEntry(job, "aaaa", 1)
  cacheEntry(job, "bbbb")
  writeFileSync(join(job, ".turbo/cache-created.txt"), created.join("\n") + "\n")
  expect(cacheStep("new_results", job)).toBe("created=true\n")

  const save = yield* tempFolder
  mkdirSync(join(save, "temporary/task-results"), { recursive: true })
  writeFileSync(join(save, "turbo.json"), JSON.stringify({ cacheMaxAge: "7d" }))
  const kept = cacheEntry(save, "cccc", 2)
  cacheEntry(save, "dddd", 30)
  writeFileSync(join(save, "temporary/task-results/turbo-cache-verify_1.tar"), readFileSync(join(job, "temporary/turbo-cache-verify_1.tar")))
  expect(cacheStep("merge_results", save)).toBe("changed=true\n")
  expect(readdirSync(join(save, ".turbo/cache")).map(name => join(".turbo/cache", name)).sort()).toEqual([...created, ...kept].sort())
}))

it.effect("names the task cache after the runner, the tools and nothing that changes with a commit", () => Effect.gen(function* () {
  const folder = yield* tempFolder
  writeFileSync(join(folder, "package.json"), JSON.stringify({ devDependencies: { turbo: "2.0.0" } }))
  const step = `
    bun() { echo 1.0.0; }
    node() { echo v3.0.0; }
    ${workflowStep("task_cache")}`
  const output = join(folder, "outputs")
  const name = (variables: NodeJS.ProcessEnv) => runWorkflow(["-e", "-o", "pipefail", "-c", step], folder,
    { ...process.env, GITHUB_OUTPUT: output, RUNNER_ARCH: "X64", ...variables })
  expect(name({ ImageOS: "ubuntu24" }).status).toBe(0)
  expect(readFileSync(output, "utf8")).toBe("prefix=turbo-ubuntu24-X64-2.0.0-bun-1.0.0-node-v3.0.0-\n")
  expect(name({ ImageOS: "" }).status).not.toBe(0)
}))

it.effect("reads the task cache in every run and saves it only after a complete run of a push to main", () => Effect.sync(() => {
  const contents = readFileSync(workflow, "utf8")
  const [jobs = "", save = ""] = contents.split("\n  save_cache:\n")
  expect(jobs).not.toContain("actions/cache/save@")
  expect(jobs).not.toMatch(/actions\/cache@/u)
  expect(jobs.match(/actions\/cache\/restore@/gu)).toHaveLength(2)
  expect(save).toMatch(/^    name: save the task cache\n/u)
  expect(save).toMatch(/^    if: .*github\.event_name == 'push' && .*needs\.complete\.result == 'success'/mu)
  expect(contents.match(/^ +id: new_results\n +if: .+$/gmu)?.map(step => step.trim().split(/\n +/u)[1]))
    .toEqual(["if: github.event_name == 'push'", "if: github.event_name == 'push'"])
  expect(save.indexOf("fail-on-cache-miss: true")).toBeGreaterThan(save.indexOf("actions/cache/save@"))
  expect(contents).toContain("  push:\n    branches: [main]\n")
  expect(contents).toContain("(github.event_name == 'push' && format('ci-main-{0}', github.run_id))")
  expect(contents).not.toContain("ubuntu-latest")
}))

it.effect("gives the remote cache secrets only to the two steps that run Turbo and never uploads from GitHub", () => Effect.sync(() => {
  const contents = readFileSync(workflow, "utf8")
  const steps = contents.split(/^ {6}- /mu).filter(step => step.includes("secrets."))
  expect(steps.map(step => /hosted\.ts (?:build|verify)/u.exec(step)?.[0])).toEqual(["hosted.ts build", "hosted.ts verify"])
  for (const step of steps) {
    for (const name of ["TURBO_API", "TURBO_TEAM", "TURBO_TOKEN", "TURBO_REMOTE_CACHE_SIGNATURE_KEY"]) {
      expect(step).toContain(`          ${name}: \${{ secrets.${name} }}\n`)
    }
    expect(step).toContain("TURBO_CACHE: ${{ (inputs.cold || github.event.pull_request.head.repo.fork) && 'local:rw' || 'local:rw,remote:r' }}\n")
  }
}))

// The remote cache has no name of its own for the tools, so a new Node or Bun version has to change the key of every task.
it.effect("names the tool versions of the runners in the manifest that every cached task reads", () => Effect.sync(() => {
  const contents = readFileSync(workflow, "utf8")
  const versions = (pattern: RegExp) => new Set([...contents.matchAll(pattern)].map(match => match[1]))
  expect(versions(/node-version: '(.+)'/gu)).toEqual(new Set([manifest.engines.node]))
  expect(versions(/bun-version: (.+)/gu)).toEqual(new Set([manifest.packageManager.replace("bun@", "")]))
  const definitions: Record<string, { cache?: boolean; inputs?: string[] }> = turbo.tasks
  const forgotten = Object.entries(definitions).filter(([, task]) => task.cache !== false &&
    !isTurboRootInput(planner.manifest, (task.inputs ?? []).map(input => input.replace("$TURBO_ROOT$/", ""))))
  expect(forgotten.map(([id]) => id)).toEqual([])
}))

it.effect("keeps a Turbo run that a test starts away from the remote cache", () => Effect.sync(() => {
  expect(process.env.TURBO_CACHE).toBe("local:rw")
}))

it.effect("checks out the commit of the event in every job and never a revision that another job names", () => Effect.sync(() => {
  const contents = readFileSync(workflow, "utf8")
  const [jobs = "", save = ""] = contents.split("\n  save_cache:\n")
  const revisions = (text: string) => text.match(/^ +ref: .+$/gmu)?.map(line => line.trim())
  const eventHead = "ref: ${{ github.event.pull_request.head.sha || github.sha }}"
  expect(jobs.match(/actions\/checkout@/gu)).toHaveLength(4)
  expect(revisions(jobs)).toEqual([eventHead, eventHead, eventHead, eventHead])
  expect(save.match(/actions\/checkout@/gu)).toHaveLength(1)
  expect(revisions(save)).toEqual(["ref: ${{ github.sha }}"])
}))

it.effect("ends a stalled Git transfer in every job, so the checkout can retry it", () => Effect.sync(() => {
  const [header = ""] = readFileSync(workflow, "utf8").split("\njobs:\n")
  expect(header).toContain("\nenv:\n  GIT_HTTP_LOW_SPEED_LIMIT: '1000'\n  GIT_HTTP_LOW_SPEED_TIME: '30'\n")
}))

it.effect("publishes the hosted job limits even without a build", () => Effect.gen(function* () {
  const folder = yield* tempFolder
  const output = join(folder, "limits")
  const result = runWorkflow(["-e", "-c", workflowStep("job_limits")], workspaceRoot, { ...process.env, GITHUB_OUTPUT: output })
  expect(result.status, result.stderr).toBe(0)
  const limits = { verify: planner.maxHostedVerificationGroups, browser: planner.maxHostedBrowserGroups }
  expect(readFileSync(output, "utf8")).toBe("limits=" + JSON.stringify(limits) + "\n")
}))

it.effect("accepts a plan whose browser suites all came from the shared cache and no count that differs from the matrix", () => Effect.sync(() => {
  const check = (BROWSER_GROUPS: string, MATRIX: string, EXPECTED: string) =>
    runWorkflow(["-e", "-c", workflowStep("check_plan")], workspaceRoot, { ...process.env, BROWSER_GROUPS, MATRIX, EXPECTED }).status
  const one = '{"include":[{"id":1}]}'
  const none = '{"include":[]}'
  expect(check("3", one, "1")).toBe(0)
  expect(check("3", none, "0")).toBe(0)
  expect(check("0", none, "0")).toBe(0)
  expect(check("0", "", "")).toBe(0)
  for (const [groups, matrix, count] of [["3", one, "0"], ["3", none, "1"], ["3", none, ""], ["3", "", "0"], ["0", one, "1"]] as const) {
    expect(check(groups, matrix, count), [groups, matrix, count].join(" ")).not.toBe(0)
  }
}))

it.effect("requires each selected job and skips every other job before runner assignment", () => Effect.sync(() => {
  const contents = readFileSync(workflow, "utf8")
  const skipped: Record<string, string> = {}
  const limits = JSON.stringify({ verify: planner.maxHostedVerificationGroups, browser: planner.maxHostedBrowserGroups })
  for (const [prefix, limit, count] of [
    ["verify", planner.maxHostedVerificationGroups, "verificationCount"],
    ["browser", planner.maxHostedBrowserGroups, "browserCount"],
  ] as const) {
    for (let number = 1; number <= limit; number++) {
      const job = prefix + "_" + String(number)
      skipped[job] = "skipped"
      const block = contents.split("  " + job + ":\n")[1]?.split("\n\n")[0]
      expect(block).toContain("name: " + prefix + " (" + String(number) + ")\n")
      expect(block).toContain("needs.gates.outputs." + count + " >= " + String(number) + "\n")
    }
  }
  const complete = (values: Record<string, string>, selected = true, publishedLimits = limits) => {
    const groups = selected ? "[1]" : "[]"
    const browser = selected ? '{"include":[{"id":1}]}' : '{"include":[]}'
    const results = {
      plan: { result: "success", outputs: { install: String(selected) } },
      gates: { result: "success", outputs: { groups, browser, limits: publishedLimits } },
      ...Object.fromEntries(Object.entries(values).map(([name, result]) => [name, { result }])),
    }
    return spawnSync("bash", ["-e", "-c", workflowStep("require_jobs")], {
      env: { ...process.env, RESULTS: JSON.stringify(results) },
    }).status
  }
  const assigned = { ...skipped, verify_1: "success", browser_1: "success" }
  expect(complete(assigned)).toBe(0)
  expect(complete(assigned, true, "")).not.toBe(0)
  for (const key of ["plan", "gates", "verify_1", "browser_1"]) {
    for (const status of ["failure", "cancelled", "skipped"]) expect(complete({ ...assigned, [key]: status })).not.toBe(0)
  }
  expect(complete({ ...assigned, browser_2: "success" })).not.toBe(0)
  for (const key of ["verify_1", "browser_1", "verify_2", "browser_2"]) {
    const missing = Object.fromEntries(Object.entries(assigned).filter(([name]) => name !== key))
    expect(complete(missing), key).not.toBe(0)
    expect(complete({ ...missing, [key + "00"]: "skipped" }), key).not.toBe(0)
  }
  expect(complete(skipped, false)).toBe(0)
}))
