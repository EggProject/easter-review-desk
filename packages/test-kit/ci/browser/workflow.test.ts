import { execFileSync, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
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

it.effect("excludes only the headed MV3 smoke capture from the CI browser step", () => Effect.sync(() => {
  const run = workflowStep("run_browser")

  const tasks = browserSuites()
  const local = listedTests(execFileSync(process.execPath, [playwright, "test", "--list", ...tasks.map((task) => `browser/${task}/`)], {
    cwd: testKit,
    encoding: "utf8",
  }))

  // Listing through Playwright keeps this check independent of Docker and Chrome startup.
  const ci = listedTests(execFileSync("bash", ["-e", "-o", "pipefail", "-c", `
    bun() {
      [[ "$1" == run && "$2" == browser ]]
      local feature=$3
      shift 3
      "$NODE_BINARY" "$PLAYWRIGHT_CLI" test "browser/$feature" "$@" --list
    }
    ${run}
  `], {
    cwd: testKit,
    encoding: "utf8",
    env: { ...process.env, BROWSER_TASKS: tasks.join(" "), NODE_BINARY: process.execPath, PLAYWRIGHT_CLI: playwright },
  }))

  expect(local.filter((line) => capture.test(line))).toHaveLength(1)
  expect(ci).toEqual(local.filter((line) => !capture.test(line)))
}), 15_000)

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
      { id: 1, suites: "image-pair", prerequisites: "" },
      { id: 2, suites: "video-marks", prerequisites: "" },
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
