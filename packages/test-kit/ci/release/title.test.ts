import { mkdirSync, writeFileSync } from "node:fs"
import { delimiter, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { tempFolder } from "../../src/effect/temp-folder.ts"
import { workspaceRoot } from "../affected/workspace.ts"
import { runStep, titleWorkflow } from "./workflow.ts"

const gh = `#!/bin/sh
[ "$*" = "api repos/EggProject/easter-review-desk/pulls/17 --jq .title" ] && printf '%s\\n' "$TITLE"
`

it.live.each([
  { title: "feat(web): keep the zoom", status: 0 },
  { title: "revert: keep the zoom", status: 0 },
  { title: 'Revert "feat(web): keep the zoom (#603)"', status: 3 },
  { title: "Keep the zoom", status: 3 },
  { title: 'fix: "$(exit 9)" `exit 9`', status: 0 },
  // Put together here, because the check of the commits would reject the test file that contains it.
  { title: `fix(web): read ${["", "Users", "jdoe"].join("/")}/project`, status: 3 },
])("checks $title", ({ title, status }) => Effect.scoped(Effect.gen(function* () {
  const tools = join(yield* tempFolder, "tools")
  mkdirSync(tools)
  writeFileSync(join(tools, "gh"), gh, { mode: 0o755 })
  const result = yield* Effect.promise(() => runStep(titleWorkflow, "Check the title as a commit message", workspaceRoot, {
    PATH: [tools, process.env.PATH].join(delimiter), TITLE: title, NUMBER: "17",
    GITHUB_REPOSITORY: "EggProject/easter-review-desk", NODE_PATH: "packages/test-kit/node_modules",
  }))
  expect(result.status, result.output).toBe(status)
})))

it.effect("checks every new head and every renamed title outside the CI groups", () => Effect.sync(() => {
  expect(titleWorkflow).toContain("types: [opened, edited, synchronize, reopened, ready_for_review]")
  expect(titleWorkflow).toContain("format('title-draft-{0}', github.run_id) || format('title-{0}', github.event.pull_request.number) }}\n  cancel-in-progress: true")
  expect(titleWorkflow).toContain("permissions:\n  contents: read\n  pull-requests: read\n")
  expect(titleWorkflow).toContain("run: bun install --frozen-lockfile --ignore-scripts --filter @easter-review-desk/test-kit\n")
  expect(titleWorkflow).toContain("env:\n          GH_TOKEN: ${{ github.token }}\n          NODE_PATH: packages/test-kit/node_modules")
  expect(titleWorkflow).toContain("name: pull request title\n    if: github.event_name != 'pull_request' || !github.event.pull_request.draft")
}))
