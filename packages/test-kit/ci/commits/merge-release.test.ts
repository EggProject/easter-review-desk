import { expect, it } from "@effect/vitest"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"
import { expectSquash } from "./squash.ts"

it.effect("allows the exact approved bootstrap while main is pinned", () => withProcessFixture((root) => {
  const approved = localCiFixture(root, "bootstrap")
  const { status, stderr, stdout } = approved.merge()
  expect(status, stderr).toBe(0)
  expect(stdout).toContain(`merged as ${approved.merged}`)
  const report = approved.report()
  expect(report).toContain(`"main": "${approved.main}"`)
  expect(report).toContain(`"controller": "${approved.head}"`)
  expect(report).toContain(`"head": "${approved.head}"`)
  expectSquash(approved)
  expect(approved.locked()).toBe(false)
}))

it.effect("rejects an invalid PR number before calling GitHub", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root)
  const result = fixture.merge("--auto")
  expect(result.status).not.toBe(0)
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("usage: bun _github/scripts/commits/merge-pr.ts")
  expect(result.stderr).toContain('REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)"')
  expect(result.stdout + result.stderr).not.toContain(fixture.credentials.REVIEW_DESK_CI_STATUS_TOKEN)
  expect(fixture.calls()).toBe("")
}))

it.effect.each(["merged-state", "merged-sha"])("fails merge readback on %s", (scenario) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain(scenario === "merged-state" ? "could not confirm PR #17 is MERGED" : "invalid resulting commit SHA")
  expect(result.stdout).not.toContain("merged as")
  expectSquash(fixture)
  expect(fixture.calls()).not.toContain(fixture.authCall)
}))

it.effect("uses the tested SHA when GitHub rejects a push racing the final readback", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "merge-race")
  const result = fixture.merge()
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain("head SHA did not match")
  expectSquash(fixture)
  expect(fixture.calls()).not.toContain("state,mergeCommit")
  expect(fixture.calls()).not.toContain(fixture.authCall)
}))

it.effect.each([
  { scenario: "github-release-failure", phase: "github-release", diagnostic: "github-release exit 23", calls: 1 },
  { scenario: "release-lock-lost", phase: "github-release", diagnostic: "github-release exit 23", calls: 1 },
  { scenario: "release-pr-failure", phase: "release-pr", diagnostic: "release-pr exit 23", calls: 2 },
  { scenario: "release-signal", phase: "github-release", diagnostic: "github-release exit SIGTERM", calls: 1 },
  { scenario: "release-hangup", phase: "github-release", diagnostic: "github-release exit SIGTERM", calls: 1 },
  { scenario: "release-landed-both", phase: "workflow layout", diagnostic: "ambiguous release workflow layout", calls: 0 },
  { scenario: "release-interrupted", phase: "github-release", diagnostic: "github-release exit SIGTERM", calls: 1 },
  { scenario: "release-missing-cli", phase: "resolve CLI", diagnostic: "ENOENT", calls: 0 },
  { scenario: "release-empty-token", phase: "authenticate", diagnostic: "token is empty", calls: 0 },
  { scenario: "release-auth-error", phase: "authenticate", diagnostic: "could not obtain the owner GitHub token", calls: 0 },
  { scenario: "release-log-error", phase: "release log", diagnostic: "", calls: 0 },
  { scenario: "release-both", phase: "workflow layout", diagnostic: "ambiguous release workflow layout", calls: 0 },
  { scenario: "release-neither", phase: "workflow layout", diagnostic: "ambiguous release workflow layout", calls: 0 },
  { scenario: "release-drift", phase: "workflow layout", diagnostic: "candidate and landed release workflow layouts differ", calls: 0 },
])("preserves the merge after $scenario fails release", ({ scenario, phase, diagnostic, calls }) =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, scenario, "_github")
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(2)
    expect(result.stdout).toContain(`merged as ${fixture.merged}`)
    expect(result.stderr).toContain(`Release failed in ${phase}`)
    expect(result.stderr).toContain("bun _github/scripts/commits/local-ci-release.ts")
    expect(fixture.report()).toContain('"verdict": "success"')
    expect(fixture.calls().match(/state=(?:pending|success|error|failure)/gu)?.at(-1)).toBe("state=success")
    expect(fixture.releaseProcesses()).toHaveLength(calls)
    const releaseLog = scenario === "release-log-error" ? "" : fixture.releaseLog()
    if (diagnostic) expect(releaseLog).toContain(diagnostic)
    if (scenario === "release-pr-failure") expect(releaseLog).toContain("github-release exit 0")
    if (phase === "workflow layout" || phase === "release log" || phase === "resolve CLI") {
      expect(fixture.calls()).not.toContain(fixture.authCall)
    }
    expect(result.stdout + result.stderr + releaseLog + fixture.report() + fixture.log() + fixture.calls())
      .not.toContain(fixture.releaseToken)
    expect(fixture.releaseWorkspaces()).toEqual([])
    expect(fixture.locked()).toBe(false)
  }))

it.effect("rejects a branch change on the final PR read after publishing success", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "no-install", "_github", [{}, {}, { headRefName: "replacement" }])
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("changed; rerun local CI")
  expect(fixture.calls()).toContain("state=success")
  expect(fixture.report()).toContain('"verdict": "error"')
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.calls()).not.toContain(fixture.authCall)
}))
