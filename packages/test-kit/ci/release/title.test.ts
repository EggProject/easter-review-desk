import { mkdirSync, writeFileSync } from "node:fs"
import { delimiter, dirname, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { workspaceRoot } from "@easter-review-desk/planner-tests/planner-tests"
import { runStep, titleWorkflow } from "./workflow.ts"

const gh = `#!/bin/sh
case "$*" in
  'api repos/EggProject/easter-review-desk/pulls/17 --jq .title') printf '%s\\n' "$TITLE" ;;
  'api repos/EggProject/easter-review-desk/pulls/17 --jq .body // ""') printf '%s\\n' "$DESCRIPTION" ;;
  *) exit 1 ;;
esac
`

const pathStep = "Check the title and the description for the path of a home folder"
const titleStep = "Check the title as a commit message"
// Put together here, because the check of the commits would reject the test file that contains it.
const person = "jdoe"
const folder = ["", "Users", person].join("/")

// Runs the two steps as the job does: the second one only after the first one passed.
function runTitle(title: string, description: string) {
  return Effect.scoped(Effect.gen(function* () {
    const temporary = yield* tempFolder
    const tools = join(temporary, "tools")
    mkdirSync(tools)
    writeFileSync(join(tools, "gh"), gh, { mode: 0o755 })
    const env = { PATH: [tools, dirname(process.execPath), process.env.PATH].join(delimiter), TITLE: title,
      DESCRIPTION: description, NUMBER: "17", GITHUB_REPOSITORY: "EggProject/easter-review-desk",
      NODE_PATH: "packages/test-kit/node_modules", RUNNER_TEMP: temporary }
    const run = (step: string) => Effect.promise(() => runStep(titleWorkflow, step, workspaceRoot, env))
    const path = yield* run(pathStep)
    return path.status === 0 ? { path, lint: yield* run(titleStep) } : { path, lint: undefined }
  }))
}

it.live.each([
  { title: "feat(web): keep the zoom", status: 0 },
  { title: "revert: keep the zoom", status: 0 },
  { title: 'Revert "feat(web): keep the zoom (#603)"', status: 3 },
  { title: "Keep the zoom", status: 3 },
  { title: 'fix: "$(exit 9)" `exit 9`', status: 0 },
])("checks $title", ({ title, status }) => Effect.gen(function* () {
  const { path, lint } = yield* runTitle(title, "")
  expect(path.status, path.output).toBe(0)
  expect(lint?.status, lint?.output).toBe(status)
}))

it.live.each([
  { place: "text 1, line 1", title: `fix(web): read ${folder}/project`, description: "clean" },
  { place: "text 2, line 3", title: "fix(web): keep the zoom", description: `What:\n\n${folder}/project` },
])("rejects a home folder at $place and never prints the text", ({ place, title, description }) => Effect.gen(function* () {
  const { path, lint } = yield* runTitle(title, description)
  expect(path.status, path.output).toBe(3)
  expect(path.output).toContain(`home folder in ${place}`)
  expect(path.output).not.toContain(person)
  expect(lint).toBeUndefined()
}))

// commitlint prints the title it rejects, so the check for the path has to stop the job before it.
it.effect("checks for the path before commitlint prints the title", () => Effect.sync(() => {
  const at = (step: string) => titleWorkflow.indexOf(`- name: ${step}\n`)
  expect(at(pathStep)).toBeGreaterThan(0)
  expect(at(titleStep)).toBeGreaterThan(at(pathStep))
}))

it.effect("checks every new head and every renamed title outside the CI groups", () => Effect.sync(() => {
  expect(titleWorkflow).toContain("types: [opened, edited, synchronize, reopened, ready_for_review]")
  expect(titleWorkflow).toContain("format('title-draft-{0}', github.run_id) || format('title-{0}', github.event.pull_request.number) }}\n  cancel-in-progress: true")
  expect(titleWorkflow).toContain("permissions:\n  contents: read\n  pull-requests: read\n")
  expect(titleWorkflow).toContain("run: bun install --frozen-lockfile --ignore-scripts --filter @easter-review-desk/test-kit\n")
  expect(titleWorkflow).toContain("env:\n          NODE_PATH: packages/test-kit/node_modules")
  expect(titleWorkflow).toContain("name: pull request title\n    if: github.event_name != 'pull_request' || !github.event.pull_request.draft")
}))
