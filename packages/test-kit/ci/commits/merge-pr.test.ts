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
  expect(fixture.calls().split("\n").filter((line) => line.includes('"--affected"'))).toEqual([
    '["bunx","turbo","run","build","--affected"]',
    '["bunx","turbo","run","test","--affected","--concurrency=1"]',
    '["bunx","turbo","run","typecheck","--affected"]',
    '["bunx","turbo","run","lint","--affected"]',
  ])
  expect(fixture.calls().split("\n").filter((line) => line.startsWith('["scm"'))).toEqual(
    Array.from({ length: 5 }, () => JSON.stringify(["scm", fixture.comparison, fixture.head])),
  )
  expect(fixture.report()).toContain('"step": "verify before merge"')
  expect(fixture.log()).toContain("✓  1 ci-browser-smoke/extension.SPEC.ts")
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

const invalidPr = "must be open, non-draft, mergeable"
const changed = "PR head, target or origin/main changed"
const drift = "ci.yml differs"
const evidenceError = "could not retain local CI evidence"
const rejected = {
  closed: invalidPr, draft: invalidPr, conflict: invalidPr, fork: invalidPr, "invalid-sha": "invalid PR head SHA",
  "head-changed": changed, "target-changed": changed, "main-changed": changed, "target-branch-changed": invalidPr,
  "bad-plan": "invalid affected install", "invalid-matrix": "invalid browser group",
  "commit-failed": "commit check exited 1", "missing-tool": "commit check could not run",
  interrupted: "SIGTERM", "docker-unavailable": "inspect validation Docker could not run",
  "status-failed": "could not confirm success", foreign: "could not confirm success",
  "evidence-failed": evidenceError, "log-failed": evidenceError, "late-log": evidenceError,
  "workflow-command": drift, "workflow-condition": drift, "workflow-browser": drift,
  "browser-failed": "browser-1 tests exited 1", symlink: "symlink in browser artifact path",
  skipped: "missing passing headed MV3", absent: "missing passing headed MV3",
  omitted: "required local CI steps are incomplete", expired: "approved bootstrap", "wrong-approval": "approved bootstrap",
  older: "commit check exited 1", hosted: "commit check exited 1",
}

it.effect.each(Object.entries(rejected).map(([scenario, diagnostic]) => ({ scenario, diagnostic })))("refuses to merge on $scenario", ({ scenario, diagnostic }) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status, result.stdout).not.toBe(0)
  expect(result.stderr).toContain(diagnostic)
  const calls = fixture.calls()
  expect(calls).not.toContain('["gh","pr","merge"')
  expect(fixture.workspaces()).toEqual([])
  if (["closed", "draft", "conflict", "fork", "invalid-sha"].includes(scenario)) {
    expect(calls).not.toContain("state=pending")
    return
  }
  const state = ["commit-failed", "older", "hosted", "browser-failed", "absent", "skipped"].includes(scenario)
    ? "failure" : "error"
  expect(calls.match(/state=(?:pending|success|error|failure)/gu)?.at(-1)).toBe(`state=${state}`)
  if (scenario !== "evidence-failed") expect(fixture.report()).toContain(`"verdict": "${state}"`)
  if (scenario === "log-failed") expect(calls).toContain('["git","checkout","--detach"')
  if (scenario === "omitted") {
    expect(calls).toContain('["bunx","turbo","run","lint"')
    expect(calls).not.toContain('["bunx","turbo","run","typecheck"')
  }
  if (scenario === "symlink") expect(() => fixture.artifact("trace.zip")).toThrow()
  if (scenario === "browser-failed") {
    expect(calls).toContain('["bun","run","browser","video-marks"')
    expect(fixture.artifact("trace.zip")).toBe("trace")
    expect(fixture.artifact("cart-diff.png")).toBe("pixels")
  }
  if (["older", "hosted", "omitted", "skipped", "absent", "log-failed", "evidence-failed", "docker-unavailable"].includes(scenario)) {
    expect(calls).not.toContain("state=success")
  }
}), 25_000)

it.effect("allows the exact approved bootstrap while main is pinned", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "bootstrap")
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expect(fixture.report()).toContain(`"controller": "${fixture.head}"`)
  expect(fixture.calls()).toContain('["gh","pr","merge"')
}), 25_000)

it.effect("rejects an invalid PR number before calling GitHub", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root)
  const result = fixture.merge("--auto")
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain("usage: bun .github/scripts/commits/merge-pr.ts")
  expect(fixture.calls()).toBe("")
}), 25_000)

it.effect.each(["merged-state", "merged-sha"])("fails merge readback on %s", (scenario) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain(scenario === "merged-state" ? "could not confirm PR #17 is MERGED" : "invalid resulting commit SHA")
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
