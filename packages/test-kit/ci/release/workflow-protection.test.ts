import { execFileSync } from "node:child_process"
import { readFileSync, readdirSync, writeFileSync } from "node:fs"
import { delimiter, join, parse as parsePath } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { runStep, titleWorkflow, workflow as release } from "./workflow.ts"

const Fields = Schema.Record(Schema.String, Schema.Unknown)
const decode = Schema.decodeUnknownSync(Schema.Struct({ on: Schema.Unknown, permissions: Schema.optional(Schema.Unknown), jobs: Schema.Record(Schema.String, Fields) }))

// The tests run in Node.js, which has no YAML parser. The SHA of an action is left out, because Dependabot changes it.
function parse(workflow: string): unknown {
  const json = execFileSync("bun", ["-e", "console.log(JSON.stringify(Bun.YAML.parse(await Bun.stdin.text())))"], { input: workflow, encoding: "utf8" })
  return JSON.parse(json.replace(/("uses":"[^"@]+@)[0-9a-f]{40}"/gu, '$1SHA"'))
}

const source = (name: string) => readFileSync(new URL(`../../../../.github/workflows/${name}.yml`, import.meta.url), "utf8")
const read = (name: string) => parse(source(name))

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
          { uses: "oven-sh/setup-bun@SHA", with: { "bun-version": "1.5.0", "no-cache": true } },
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
  expect(Object.values(jobs).map(job => [job.name, job.if, job["runs-on"]])).toEqual([["pull request title", notADraft, "ubuntu-24.04"]])
  // The condition of the job is the only key of this kind, so no step has one.
  expect(JSON.stringify(jobs).match(/"(?:if|continue-on-error)":/gu)).toEqual(['"if":'])
}))

const anyCommand: unknown = expect.any(String)

// Both look for the path of a home folder in texts and mark them, so a finding needs a token that writes. That is
// why they run the script of the default branch and not the one of a pull request.
const marking = (step: Readonly<Record<string, unknown>>) => ({
  "runs-on": "ubuntu-24.04", "timeout-minutes": 5,
  permissions: { contents: "read", issues: "write", "pull-requests": "write" },
  steps: [
    { ...checkout, with: { "persist-credentials": false, ref: "${{ github.event.repository.default_branch }}" } },
    { uses: "actions/setup-node@SHA", with: { "node-version": "26.13.1", "package-manager-cache": false } },
    { ...step, run: anyCommand },
  ],
})

it.effect("the text workflow is exactly the reviewed one, also for the review of a draft", () => Effect.sync(() => {
  expect(read("text")).toEqual({
    name: "text",
    on: {
      issues: { types: ["opened", "edited"] },
      issue_comment: { types: ["created", "edited"] },
      pull_request_review: { types: ["submitted", "edited"] },
      pull_request_review_comment: { types: ["created", "edited"] },
    },
    permissions: {},
    jobs: {
      text: marking({
        name: "Check the text for the path of a home folder",
        env: {
          // The event of a comment has its issue too, so the comment stands first.
          ADDRESS: "${{ github.event.comment.html_url || github.event.review.html_url || github.event.issue.html_url }}",
          GH_TOKEN: "${{ github.token }}",
          NUMBER: "${{ github.event.issue.number || github.event.pull_request.number }}",
        },
      }),
    },
  })
}))

it.effect("the reviews workflow is exactly the reviewed one", () => Effect.sync(() => {
  expect(read("reviews")).toEqual({
    name: "reviews",
    on: { schedule: [{ cron: "23 3 * * *" }], workflow_dispatch: null },
    permissions: {},
    jobs: {
      reviews: marking({
        name: "Check the reviews of the last seven days for the path of a home folder",
        env: { GH_TOKEN: "${{ github.token }}" },
      }),
    },
  })
}))

it.effect("no command of the text and reviews workflows holds an expression", () => Effect.sync(() => {
  const steps = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ run: Schema.optional(Schema.String) })))
  for (const job of ["text", "reviews"].flatMap(name => Object.values(decode(read(name)).jobs))) {
    for (const step of steps(job["steps"])) expect(step.run ?? "").not.toContain("${{")
  }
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

const Steps = Schema.decodeUnknownSync(Schema.Array(Fields))
const Uses = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ uses: Schema.optional(Schema.String) })))
const dockerVersion = "5:29.10.2-1~ubuntu.24.04~noble"

// The installer reads one platform of an image with a flag that the Docker of the runner does not have.
it.effect("only the job that builds the deployment images installs Docker, in the pinned version and before the build", () => Effect.sync(() => {
  const installed = "needs.plan.outputs.install == 'true'"
  const docker = { name: "Install Docker", if: installed, env: { DOCKER_VERSION: dockerVersion } }
  const order = Object.entries(decode(read("ci")).jobs).flatMap(([name, job]) => Steps(job["steps"]).flatMap(step => {
    if (String(step["run"]).includes("docker-ce")) return [[name, step]]
    return String(step["run"]).includes("hosted.ts build") ? [[name, step["if"]]] : []
  }))
  expect(order).toMatchObject([["gates", docker], ["gates", installed]])
}))

it.effect.each([
  { running: "29.10.2 29.10.2", status: 0 },
  { running: "29.10.2 28.0.4", status: 1 },
  { running: "28.0.4 29.10.2", status: 1 },
])("the Docker step ends with $status when client and server are $running", ({ running, status }) => Effect.gen(function* () {
  const programs = yield* tempFolder
  writeFileSync(join(programs, "sudo"), '#!/bin/sh\necho "$@"\n', { mode: 0o700 })
  writeFileSync(join(programs, "docker"), `#!/bin/sh\necho "${running}"\n`, { mode: 0o700 })
  const result = yield* Effect.promise(() => runStep(source("ci"), "Install Docker", programs, {
    PATH: [programs, process.env["PATH"]].join(delimiter), DOCKER_VERSION: dockerVersion,
  }))
  expect(result.status).toBe(status)
  expect(result.output).toContain(`docker-ce=${dockerVersion} docker-ce-cli=${dockerVersion}\n`)
}))

// The Actions settings of the repository refuse every other action and every shorter pin, and the whole run then ends before its first job.
const allowedAction = /^(?:(?:EggProject|actions|github)\/[^@]+|oven-sh\/setup-bun)@SHA$/u

it.effect("every workflow uses only the allowed actions, each pinned to a full commit SHA", () => Effect.sync(() => {
  const names = readdirSync(new URL("../../../../.github/workflows", import.meta.url)).map(name => parsePath(name).name)
  const actions = names.flatMap(name => Object.values(decode(read(name)).jobs))
    .flatMap(job => Uses([job, ...Steps(job["steps"] ?? [])]))
    .flatMap(({ uses }) => uses === undefined ? [] : [uses])
  expect(actions).not.toEqual([])
  expect(actions.filter(uses => !allowedAction.test(uses))).toEqual([])
}))
