import { readFileSync, writeFileSync } from "node:fs"
import { delimiter, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { run, scripts, withProcessFixture } from "./process-fixture.ts"

const head = "a".repeat(40)
const nextHead = "b".repeat(40)
const target = "c".repeat(40)
const mergeSha = "d".repeat(40)
const fakeGh = join(import.meta.dirname, "fake-gh.mts")

interface Scenario {
  readonly state?: string
  readonly mergeable?: string
  readonly prHead?: string
  readonly ciHead?: string
  readonly reportedRunHead?: string
  readonly status?: string
  readonly conclusion?: string
  readonly stepConclusion?: string
  readonly headAtMerge?: string
  readonly mergedState?: string
  readonly resultingSha?: string
}

function setup(root: string, scenario: Scenario = {}) {
  function write(file: string, content: string): void {
    writeFileSync(join(root, file), content)
  }

  write("calls", "")
  write("target", target)
  write("merge-sha", mergeSha)
  write("head-at-merge", scenario.headAtMerge ?? scenario.prHead ?? head)
  write("pr.json", JSON.stringify({
    state: scenario.state ?? "OPEN",
    mergeable: scenario.mergeable ?? "MERGEABLE",
    headRefOid: scenario.prHead ?? head,
  }))
  const ciHead = scenario.ciHead ?? head
  write(`runs-${ciHead}.json`, JSON.stringify([{ databaseId: 81 }]))
  write("run.json", JSON.stringify({
    headSha: scenario.reportedRunHead ?? ciHead,
    status: scenario.status ?? "completed",
    conclusion: scenario.conclusion ?? "success",
    jobs: [{ name: "gates", steps: [{ name: "Check pull request commits", conclusion: scenario.stepConclusion ?? "success" }] }],
  }))
  write("merged.json", JSON.stringify({
    state: scenario.mergedState ?? "MERGED",
    mergeCommit: { oid: scenario.resultingSha ?? mergeSha },
  }))
  writeFileSync(join(root, "gh"), '#!/bin/sh\nexec "$FAKE_GH_NODE" "$FAKE_GH_SCRIPT" "$@"\n', { mode: 0o755 })

  return {
    merge: (pr = "17") => run("bun", [join(scripts, "merge-pr.ts"), pr], root, {
      ...process.env,
      PATH: [root, process.env.PATH].join(delimiter),
      FAKE_GH_NODE: process.execPath,
      FAKE_GH_SCRIPT: fakeGh,
    }),
    calls: () => readFileSync(join(root, "calls"), "utf8"),
    target: () => readFileSync(join(root, "target"), "utf8"),
  }
}

function mergeCall(sha: string): string {
  return JSON.stringify(["pr", "merge", "17", "--rebase", "--match-head-commit", sha])
}

it.effect("rebase-merges a MERGEABLE head with successful CI and reports the resulting SHA", () =>
  withProcessFixture((root) => {
    const fixture = setup(root)
    const result = fixture.merge()

    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(`PR #17 is MERGEABLE at ${head}; CI run 81 succeeded for that head`)
    expect(result.stdout).toContain(`PR #17 merged as ${mergeSha}`)
    expect(fixture.calls().trim().split("\n")).toEqual([
      JSON.stringify(["pr", "view", "17", "--json", "state,mergeable,headRefOid"]),
      JSON.stringify(["run", "list", "--workflow", "ci.yml", "--event", "pull_request", "--commit", head,
        "--limit", "1", "--json", "databaseId"]),
      JSON.stringify(["run", "view", "81", "--json", "headSha,status,conclusion,jobs"]),
      mergeCall(head),
      JSON.stringify(["pr", "view", "17", "--json", "state,mergeCommit"]),
    ])
    expect(fixture.target()).toBe(mergeSha)
  }))

it.effect.each([
  { name: "a closed PR", scenario: { state: "CLOSED" }, reason: "CLOSED; expected OPEN" },
  { name: "a conflicting PR", scenario: { mergeable: "CONFLICTING" }, reason: "CONFLICTING; expected MERGEABLE" },
  { name: "unknown mergeability", scenario: { mergeable: "UNKNOWN" }, reason: "UNKNOWN; expected MERGEABLE" },
  { name: "a missing CI run", scenario: { ciHead: "e".repeat(40) }, reason: `no pull request CI run for current head ${head}` },
  { name: "an in-progress run", scenario: { status: "in_progress", conclusion: "" }, reason: "in_progress; expected completed" },
  { name: "a failed run", scenario: { conclusion: "failure" }, reason: "concluded failure; expected success" },
  { name: "a skipped commit check", scenario: { stepConclusion: "skipped" }, reason: "has no successful commit check" },
  { name: "only a green run on the previous head", scenario: { prHead: nextHead }, reason: `no pull request CI run for current head ${nextHead}` },
  { name: "a run response with a different SHA", scenario: { reportedRunHead: nextHead }, reason: `is for ${nextHead}; current head is ${head}` },
])("refuses $name without calling merge or changing the target", ({ scenario, reason }) =>
  withProcessFixture((root) => {
    const fixture = setup(root, scenario)
    const result = fixture.merge()

    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(reason)
    expect(fixture.calls()).not.toContain('["pr","merge"')
    expect(fixture.target()).toBe(target)
  }))

it.effect("rejects an invalid PR number before calling gh", () =>
  withProcessFixture((root) => {
    const fixture = setup(root)
    const result = fixture.merge("--auto")

    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain("<pr-number>")
    expect(fixture.calls()).toBe("")
    expect(fixture.target()).toBe(target)
  }))

it.effect("passes the original SHA after a late push and merges only after checking the new head", () =>
  withProcessFixture((root) => {
    const first = setup(root, { headAtMerge: nextHead })
    const refused = first.merge()
    expect(refused.status).not.toBe(0)
    expect(refused.stderr).toContain(`merge refused for PR #17 at ${head}: head SHA did not match`)
    expect(first.calls()).toContain(mergeCall(head))
    expect(first.calls()).not.toContain("mergeCommit")
    expect(first.target()).toBe(target)

    const next = setup(root, { prHead: nextHead, ciHead: nextHead })
    const accepted = next.merge()
    expect(accepted.status, accepted.stderr).toBe(0)
    expect(accepted.stdout).toContain(`PR #17 is MERGEABLE at ${nextHead}; CI run 81 succeeded for that head`)
    expect(next.calls()).toContain(mergeCall(nextHead))
    expect(next.target()).toBe(mergeSha)
  }))

it.effect.each([
  { name: "the PR is still open", scenario: { mergedState: "OPEN" }, reason: "is OPEN after merge; expected MERGED" },
  { name: "the resulting SHA is invalid", scenario: { resultingSha: "abc" }, reason: "is MERGED but has no valid resulting commit SHA" },
])("fails readback when $name", ({ scenario, reason }) =>
  withProcessFixture((root) => {
    const fixture = setup(root, scenario)
    const result = fixture.merge()

    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(`PR #17 ${reason}`)
    expect(result.stdout).not.toContain("merged as")
    expect(fixture.calls()).toContain(mergeCall(head))
    expect(fixture.target()).toBe(mergeSha)
  }))
