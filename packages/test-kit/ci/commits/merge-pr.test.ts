import { expect, it } from "@effect/vitest"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

it.effect("runs local CI on Darwin before rebase merging the inspected head", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root)
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain(`merged as ${fixture.merged}`)
  expect(fixture.calls()).toContain(`["gh","pr","merge","17","--rebase","--match-head-commit","${fixture.head}"`)
  expect(fixture.calls()).not.toContain('["gh","run"')
  expect(fixture.calls()).toContain("state=pending")
  expect(fixture.calls()).toContain("state=success")
  expect(fixture.calls()).toContain(`["node",".github/scripts/commits/check.mts","${fixture.target}","${fixture.head}"]`)
  expect(fixture.calls()).toContain(`["bun","run",".github/scripts/affected/select.ts","--plan","${fixture.comparison}","${fixture.head}"]`)
  expect(fixture.calls()).toContain('["bunx","turbo","run","test","--affected","--concurrency=1"]')
  expect(fixture.calls()).toContain('["bun","run","test:ci-browser"]')
  expect(fixture.report()).toContain('"verdict": "success"')
  expect(fixture.report()).toContain('"platform": "Darwin test arm64"')
  for (const command of ["git", "bun", "bunx", "node", "docker", "descendant"]) {
    expect(fixture.calls()).toContain(`credential-free ${command}\n`)
  }
  expect(fixture.calls()).toContain("trusted publisher authenticated")
  const evidence = fixture.log() + fixture.report()
  for (const credential of [...Object.values(fixture.credentials), "fake-authenticated-gh-session", "fake-owner-helper"]) {
    expect(evidence.includes(credential)).toBe(false)
  }
  expect(fixture.workspaces()).toEqual([])
}), 25_000)

it.effect.each([
  "closed", "draft", "conflict", "fork", "invalid-sha", "head-changed", "target-changed",
  "main-changed", "target-branch-changed", "bad-plan", "invalid-matrix", "commit-failed",
  "missing-tool", "interrupted", "docker-unavailable", "status-failed", "evidence-failed", "log-failed",
  "workflow-command", "workflow-condition", "workflow-browser", "browser-failed",
])("refuses to merge on %s", (scenario) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status, result.stdout).not.toBe(0)
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.workspaces()).toEqual([])
  if (scenario === "docker-unavailable" || scenario === "log-failed") {
    expect(fixture.calls()).not.toContain("state=success")
    expect(fixture.report()).toContain('"verdict": "error"')
    expect(result.stderr).toContain(scenario === "log-failed" ? "could not retain local CI evidence" : "inspect validation Docker could not run")
    if (scenario === "log-failed") expect(fixture.calls()).toContain('["git","checkout","--detach"')
  }
  if (scenario === "browser-failed") {
    expect(fixture.calls()).toContain('["bun","run","browser","video-marks"')
    expect(fixture.artifact()).toBe("trace")
  }
}), 25_000)

it.effect("rejects an invalid PR number before calling GitHub", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root)
  expect(fixture.merge("--auto").status).not.toBe(0)
  expect(fixture.calls()).toBe("")
}), 25_000)

it.effect.each(["merged-state", "merged-sha"])("fails merge readback on %s", (scenario) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status).not.toBe(0)
  expect(result.stdout).not.toContain("merged as")
  expect(fixture.calls()).toContain('["gh","pr","merge"')
}), 25_000)

it.effect("uses the tested SHA when GitHub rejects a push racing the final readback", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "merge-race")
  const result = fixture.merge()
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain("head SHA did not match")
  expect(fixture.calls()).toContain(`["gh","pr","merge","17","--rebase","--match-head-commit","${fixture.head}"`)
  expect(fixture.calls()).not.toContain("state,mergeCommit")
}), 25_000)
