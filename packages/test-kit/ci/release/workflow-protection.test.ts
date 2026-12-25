import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { titleWorkflow, workflow as release } from "./workflow.ts"

const Fields = Schema.Record(Schema.String, Schema.Unknown)
const decode = Schema.decodeUnknownSync(Schema.Struct({ on: Schema.Unknown, permissions: Schema.optional(Schema.Unknown), jobs: Schema.Record(Schema.String, Fields) }))

// The tests run in Node.js, which has no YAML parser. The SHA of an action is left out, because Dependabot changes it.
function parse(workflow: string): unknown {
  const json = execFileSync("bun", ["-e", "console.log(JSON.stringify(Bun.YAML.parse(await Bun.stdin.text())))"], { input: workflow, encoding: "utf8" })
  return JSON.parse(json.replace(/("uses":"[^"@]+@)[0-9a-f]{40}"/gu, '$1SHA"'))
}

const read = (name: string) => parse(readFileSync(new URL(`../../../../.github/workflows/${name}.yml`, import.meta.url), "utf8"))

// The condition of every job: only a draft starts none.
const notADraft = "github.event_name != 'pull_request' || !github.event.pull_request.draft"
const pullRequest = { types: ["opened", "synchronize", "reopened", "ready_for_review"] }
const checkout = { uses: "actions/checkout@SHA", with: { "persist-credentials": false } }
const concurrency = (name: string) => ({
  group: `\${{ github.event.pull_request.draft && format('${name}-draft-{0}', github.run_id) || format('${name}-{0}', github.event.pull_request.number || github.run_id) }}`,
  "cancel-in-progress": true,
})

it.effect("the audit workflow is exactly the reviewed one", () => Effect.sync(() => {
  expect(read("audit")).toEqual({
    name: "audit",
    on: { pull_request: pullRequest, schedule: [{ cron: "37 4 * * *" }], workflow_dispatch: null },
    permissions: {},
    concurrency: concurrency("audit"),
    jobs: {
      "bun-audit": {
        if: notADraft, "runs-on": "ubuntu-24.04", "timeout-minutes": 5, permissions: { contents: "read" },
        steps: [
          checkout,
          { uses: "oven-sh/setup-bun@SHA", with: { "bun-version": "1.4.5", "no-cache": true } },
          { uses: "actions/setup-node@SHA", with: { "node-version": "26.13.1", "package-manager-cache": false } },
          { name: "Check the packages of every lockfile", run: "node .github/scripts/audit/run.mts" },
        ],
      },
    },
  })
}))

it.effect("the CodeQL workflow is exactly the reviewed one", () => Effect.sync(() => {
  const job = (language: string) => ({
    if: notADraft, "runs-on": "ubuntu-24.04", "timeout-minutes": 20, permissions: { contents: "read", "security-events": "write" },
    steps: [
      checkout,
      { uses: "github/codeql-action/init@SHA", with: { languages: language, "build-mode": "none" } },
      { uses: "github/codeql-action/analyze@SHA", with: { category: `/language:${language}` } },
    ],
  })
  expect(read("codeql")).toEqual({
    name: "codeql",
    on: { pull_request: pullRequest, push: { branches: ["main"] }, schedule: [{ cron: "17 4 * * 1" }], workflow_dispatch: null },
    permissions: {},
    concurrency: concurrency("codeql"),
    jobs: {
      "codeql-actions": job("actions"),
      "codeql-javascript-typescript": job("javascript-typescript"),
      "codeql-python": job("python"),
    },
  })
}))

it.effect("the check of the title keeps its triggers and its name, only a draft skips it, and no failure is ignored", () => Effect.sync(() => {
  const { on, jobs } = decode(parse(titleWorkflow))
  expect(on).toEqual({ pull_request: { types: ["opened", "edited", "synchronize", "reopened", "ready_for_review"] } })
  expect(Object.values(jobs).map(job => [job.name, job.if])).toEqual([["pull request title", notADraft]])
  // The condition of the job is the only key of this kind, so no step has one.
  expect(JSON.stringify(jobs).match(/"(?:if|continue-on-error)":/gu)).toEqual(['"if":'])
}))

it.effect("every job of the CI and of the title check has a time limit", () => Effect.sync(() => {
  for (const [name, job] of [read("ci"), parse(titleWorkflow)].flatMap(workflow => Object.entries(decode(workflow).jobs))) {
    expect(job["timeout-minutes"], name).toEqual(expect.any(Number))
  }
}))

it.effect("the release workflow never runs for a fork, and its token can only write contents", () => Effect.sync(() => {
  const { on, permissions, jobs } = decode(parse(release))
  expect(on).toEqual({ push: { branches: ["main"] }, workflow_dispatch: null })
  expect(permissions).toEqual({ contents: "read" })
  expect(Object.values(jobs).map(job => [job.if, job.permissions])).toEqual([
    [`(${notADraft}) && github.ref == 'refs/heads/main' && github.repository == 'EggProject/easter-review-desk'`, { contents: "write" }],
  ])
  // A repository secret is within reach of every branch, so the release uses none.
  expect(release).not.toMatch(/\bsecrets\b/u)
}))
