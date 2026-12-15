import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { browserTasks } from "../../../../.github/scripts/browser/tasks.ts"

const workflow = new URL("../../../../.github/workflows/ci.yml", import.meta.url)
const testKit = new URL("../../", import.meta.url)
const playwright = createRequire(import.meta.url).resolve("@playwright/test/cli")
const capture = /^  ci-browser-smoke\/extension\.SPEC\.ts:\d+:\d+ › the headed MV3 worker captures the reference colours and returns the request ID$/

function listedTests(output: string): string[] {
  return output.split("\n").filter((line) => /^  .+:\d+:\d+ › /.test(line))
}

it.effect("excludes only the headed MV3 smoke capture from the CI browser step", () => Effect.sync(() => {
  const run = readFileSync(workflow, "utf8")
    .match(/^        id: run_browser\n(?:^ {8,}.*\n)*?^        run: \|\n((?:^ {10,}.*\n)+)/m)?.[1]
  if (run === undefined) throw new Error("Missing run script for the CI browser step")

  const tasks = Object.keys(browserTasks)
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
