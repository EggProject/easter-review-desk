import { planner } from "../../../../_github/scripts/config.ts"
import { tempFolder } from "../../src/effect/temp-folder.ts"
import { promisify } from "node:util"
import { execFile, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { beforeAll, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { browserPlan } from "../../../../_github/scripts/affected/browser-plan.ts"
import { changedFiles } from "../../../../_github/scripts/affected/git-range.mts"
import { affectedTasks, selectedTasks, taskGraph } from "../../../../_github/scripts/affected/turbo-tasks.ts"
import { affected, graph } from "./mock-tasks.ts"
import { run, select, withFixtureEffect, type Fixture } from "../affected/fixture.ts"
import { browserSuites } from "./suites.ts"

vi.mock(import("../../../../_github/scripts/affected/turbo-tasks.ts"))

const workflow = new URL("../../../../_github/workflows/ci.yml", import.meta.url)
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

const suites = browserSuites()
const groupCount = Math.min(planner.maxBrowserGroups, suites.length)
const groups = Array.from({ length: groupCount }, (_, index) => ({
  index, tasks: suites.filter((_, position) => position % groupCount === index),
}))

it.effect("includes the headed capture suite in browser discovery", () => Effect.sync(() => {
  expect(suites).toContain("ci-browser-smoke")
}))

// The workflow sends the first suite as the feature and every other suite as a filter.
function browserArguments(tasks: readonly string[]) {
  const command = spawnSync("bash", ["-e", "-o", "pipefail", "-c", `
    bun() { printf '%s\\n' "$@"; }
    ${workflowStep("run_browser")}
  `], { encoding: "utf8", env: { ...process.env, BROWSER_TASKS: tasks.join(" ") } })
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
    cwd: testKit, env: { ...process.env, LISTING: file, PLAYWRIGHT_CLI: playwright },
  })
  const output = readFileSync(file, "utf8")
  const tests = listedTests(output)
  expect(output.trimEnd().split("\n").at(-1)).toMatch(new RegExp(`^Total: ${String(tests.length)} tests in [0-9]+ files$`))
  return tests
}

describe("workflow capture exclusion", () => {
  let local: string[]
  let ci: string[]
  let options: string[]
  // Collect each real spec once per mode. Each group must produce the same options.
  beforeAll(() => Effect.gen(function* () {
    const folder = yield* tempFolder
    const args = browserArguments(suites)
    options = args.slice(suites.length)
    const lists = yield* Effect.promise(() => Promise.all([
      list(folder, "local", suites.map(task => `browser/${task}/`)),
      list(folder, "ci", args),
    ]))
    local = lists[0]
    ci = lists[1]
  }))

  it.effect("excludes only the headed MV3 capture across the complete registry", () => Effect.sync(() => {
    expect(local.filter(line => capture.test(line))).toHaveLength(1)
    expect(ci).toEqual(local.filter(line => !capture.test(line)))
  }))

  it.effect.each(groups)("checks the workflow capture exclusion in browser group $index", ({ tasks }) =>
    Effect.sync(() => {
      const [first, ...others] = tasks
      expect(browserArguments(tasks)).toEqual([
        `browser/${String(first)}`, ...others.map(task => `browser/${task}/`), ...options,
      ])
      for (const task of tasks) expect(local.some(line => line.startsWith("  " + task + "/")), task).toBe(true)
      const selected = (line: string) => tasks.some(task => line.startsWith("  " + task + "/"))
      const entries = local.filter(selected)
      expect(entries.filter(line => capture.test(line))).toHaveLength(tasks.includes("ci-browser-smoke") ? 1 : 0)
      expect(ci.filter(selected)).toEqual(entries.filter(line => !capture.test(line)))
    }))
})

it.effect("runs one browser command and propagates its failure", () => Effect.sync(() => {
  const result = spawnSync("bash", ["-e", "-o", "pipefail", "-c", `
    bun() {
      printf '%s\\n' "$@"
      return 23
    }
    ${workflowStep("run_browser")}
  `], { encoding: "utf8", env: { ...process.env, BROWSER_TASKS: "image-pair video-marks" } })
  expect(result.status).toBe(23)
  expect(result.stdout.split("\n").slice(0, 9)).toEqual([
    "run", "browser", "image-pair", "browser/video-marks/", "--update-snapshots=none",
    "--trace", "retain-on-failure", "--output", "/repo/browser-results/raw",
  ])
  expect(result.stdout.match(/^run$/gm)).toHaveLength(1)
}))

function resolveRange(fixture: Fixture, event: string, dispatchBase = "") {
  const output = join(fixture.root, ".git", "range")
  return {
    ...run("bash", ["-e", "-o", "pipefail", "-c", workflowStep("range")], fixture.root, {
      ...process.env, GITHUB_OUTPUT: output, GITHUB_EVENT_NAME: event, DISPATCH_BASE: dispatchBase,
    }),
    output,
  }
}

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
    expect(published).toBe(`base=${fixture.head}\nhead=${head}\n`)
    const args = published.trimEnd().split("\n").map((line) => line.slice(line.indexOf("=") + 1))
    const preplan = select(fixture.root, ["--plan", ...args])
    expect(preplan.status, preplan.stderr).toBe(0)
    expect(preplan.install).toBe("true")
    const [base, tip] = args
    if (!base || !tip) throw new Error("missing published range")
    vi.mocked(selectedTasks).mockImplementation((root, from, to) => {
      const paths = changedFiles(root, { base: from, head: to })
      return paths.some((path) => path.startsWith("packages/test-kit/")) ? ["@easter-review-desk-mcp/test-kit#test"] : []
    })
    expect(selectedTasks(fixture.root, base, tip)).toContain("@easter-review-desk-mcp/test-kit#test")
    vi.mocked(affectedTasks).mockImplementation((root, from, to, names, only) =>
      affected(names, changedFiles(root, { base: from, head: to }), only))
    vi.mocked(taskGraph).mockImplementation((_root, names) => graph(names))
    expect(browserPlan(fixture.root, base, tip)).toEqual({ include: [
      { id: 1, suites: "image-pair", prerequisites: "@easter-review-desk-mcp/test-kit#build" },
      { id: 2, suites: "video-marks", prerequisites: "@easter-review-desk-mcp/test-kit#build" },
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
    expect(readFileSync(valid.output, "utf8")).toBe(`base=${fixture.head}\nhead=${head}\n`)
    const invalid = resolveRange(fixture, "workflow_dispatch", head)
    expect(invalid.status).toBe(1)
    expect(invalid.stderr).toBe("The manual base must be a commit SHA on main history.\n")
  }))
