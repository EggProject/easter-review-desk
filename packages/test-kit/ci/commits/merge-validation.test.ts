import { planner } from "../../../../.github/scripts/config.ts"
import { expect, it } from "@effect/vitest"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

const invalidPr = "must be open, non-draft, mergeable"
const changed = "PR head or source branch changed"
const drift = "ci.yml differs"
const evidenceError = "could not retain local CI evidence"
const refused = {
  closed: invalidPr, draft: invalidPr, conflict: invalidPr, fork: invalidPr, "invalid-sha": "invalid PR head SHA",
  "head-changed": changed, "target-branch-changed": invalidPr,
  expired: "approved bootstrap", "wrong-approval": "approved bootstrap",
  "bootstrap-title": "changed while reading the title", "bootstrap-main": "approved bootstrap target or origin/main changed",
}
const rejected = {
  "bad-plan": "invalid affected install", "invalid-matrix": "invalid browser group",
  "commit-failed": "commit check exited 1", "missing-tool": "commit check could not run",
  interrupted: "SIGTERM", "docker-unavailable": "inspect validation Docker could not run",
  "status-failed": "could not confirm success", foreign: "could not confirm success",
  "evidence-failed": evidenceError, "log-failed": evidenceError, "late-log": evidenceError,
  "browser-failed": "browser-1 tests exited 1", symlink: "symlink in browser artifact path",
  skipped: "missing passing headed MV3", absent: "missing passing headed MV3",
  omitted: "required local CI steps are incomplete",
  older: "commit check exited 1", hosted: "commit check exited 1",
}

it.effect.each([
  { layout: "both", scenario: "", diagnostic: "forbidden legacy CI workflow" },
  { layout: "_github", scenario: "", diagnostic: "forbidden legacy CI workflow" },
  { layout: "neither", scenario: "", diagnostic: "candidate is missing .github/workflows/ci.yml" },
  { layout: ".github", scenario: "workflow-tree-error", diagnostic: "cannot inspect tree" },
  { layout: ".github", scenario: "workflow-symlink", diagnostic: "tracked regular file" },
  { layout: ".github", scenario: "workflow-malformed", diagnostic: "malformed candidate workflow tree entry" },
  { layout: ".github", scenario: "workflow-read-error", diagnostic: "cannot read workflow blob" },
  ...["workflow-crossed", "workflow-byte", "workflow-command", "workflow-condition", "workflow-browser"]
    .map((scenario) => ({ layout: ".github" as const, scenario, diagnostic: drift })),
] as const)("rejects an invalid workflow under $layout ($scenario) before candidate execution", ({ layout, scenario, diagnostic }) =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, scenario, layout)
    const result = fixture.merge()
    const calls = fixture.calls()
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(diagnostic)
    expect(calls).not.toMatch(/"(?:bundle|clone|checkout)"|\["(?:bun|node|docker|bunx)"|\["gh","pr","merge"/u)
    expect(calls).not.toContain("state=success")
    expect(calls).not.toContain(fixture.authCall)
    expect(calls).not.toContain("statuses/")
    expect(fixture.report()).toContain('"verdict": "error"')
    expect(fixture.report()).not.toContain('"workflowSha256"')
    expect(fixture.log()).not.toContain("Verified candidate workflow")
    if (diagnostic === drift || scenario === "workflow-read-error") {
      expect(fixture.report()).toContain(`"workflowPath": "${layout}/workflows/ci.yml"`)
    } else {
      expect(fixture.report()).not.toContain('"workflowPath"')
      expect(calls).not.toContain('"show"')
    }
    expect(fixture.log()).toContain(diagnostic)
    expect(fixture.workspaces()).toEqual([])
  }))

it.effect.each(Object.entries(rejected).map(([scenario, diagnostic]) => ({ scenario, diagnostic })))("fails diagnostics on $scenario", ({ scenario, diagnostic }) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.diagnostic()
  expect(result.status, result.stdout).not.toBe(0)
  expect(result.stderr).toContain(diagnostic)
  const calls = fixture.calls()
  expect(calls).not.toContain('["gh","pr","merge"')
  expect(calls).not.toContain(fixture.authCall)
  expect(fixture.workspaces()).toEqual([])
  const state = ["commit-failed", "older", "hosted", "browser-failed", "absent", "skipped"].includes(scenario)
    ? "failure" : "error"
  expect(calls.match(/state=(?:pending|success|error|failure)/gu)?.at(-1)).toBe(`state=${state}`)
  if (scenario !== "evidence-failed") expect(fixture.report()).toContain(`"verdict": "${state}"`)
  if (scenario === "log-failed") expect(calls).toContain('["git","checkout","--detach"')
  if (scenario === "omitted") {
    expect(calls).toContain('["bunx","turbo","run","@scope/web#lint"')
    expect(calls).not.toContain('["bunx","turbo","run","@scope/web#typecheck"')
  }
  if (scenario === "symlink") expect(() => fixture.artifact("trace.zip")).toThrow()
  if (scenario === "browser-failed") {
    const imageGroup = planner.maxBrowserGroups > 2 ? '["bun","run","browser","image-pair"' : '"browser/image-pair/"'
    expect(calls.split("\n").filter(line => line.startsWith('["bun","run","browser",')).join("\n")).toContain(imageGroup)
    expect(fixture.artifact("trace.zip")).toBe("trace")
    expect(fixture.artifact("cart-diff.png")).toBe("pixels")
  }
  if (["older", "hosted", "omitted", "skipped", "absent", "log-failed", "evidence-failed", "docker-unavailable"].includes(scenario)) {
    expect(calls).not.toContain("state=success")
  }
}))

it.effect.each([
  ...Object.entries(refused).map(([scenario, diagnostic]) => ({ scenario, diagnostic })),
  ...["head", "branch", "pr", "repo", "fork", "event", "path", "target", "empty", "missing"]
    .map(reason => ({ scenario: "actions-" + reason, diagnostic: "No matching .github/workflows/ci.yml run" })),
  ...["failed", "skipped", "pending"].map(reason => ({ scenario: "actions-" + reason, diagnostic: "did not succeed" })),
  ...["skip-plan", "skip-gates", "skip-step-plan", "skip-step-gates", "missing-plan", "missing-gates", "job-run", "job-head",
    "skip-browser (1)", "skip-browser-run", "skip-browser-report", "skip-verify (1)", "skip-verify", "offset-browser", "duplicate-verify"]
    .map(reason => ({ scenario: "actions-" + reason, diagnostic: "Expected one successful" })),
  ...["missing-marker", "skip-marker", "duplicate-marker", "inconsistent", "overflow", "skip-execution"]
    .map(reason => ({ scenario: "actions-" + reason, diagnostic: "Invalid or incomplete verified plan" })),
  { scenario: "actions-skip-groups", diagnostic: "Invalid verification group count" },
  { scenario: "actions-missing-verify", diagnostic: "Unexpected verify groups" },
  { scenario: "actions-run-unselected", diagnostic: "Expected one skipped" },
  { scenario: "actions-skip-matrix", diagnostic: "Expected one successful CI complete" },
  { scenario: "actions-missing-complete", diagnostic: "Expected one successful CI complete" },
  { scenario: "actions-missing-browser", diagnostic: "Unexpected browser groups" },
  { scenario: "actions-extra-browser", diagnostic: "Unexpected browser groups" },
  { scenario: "actions-retry", diagnostic: "run changed during verification" },
])("refuses to merge on $scenario", ({ scenario, diagnostic }) => withProcessFixture(root => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status, result.stdout).toBe(1)
  expect(result.stderr).toContain(diagnostic)
  expect(fixture.calls()).not.toMatch(/statuses\/|"bundle"|"clone"|"docker"|"bun"|"bunx"|"pr","merge"/u)
  expect(fixture.calls()).not.toContain(fixture.authCall)
  expect(fixture.workspaces()).toEqual([])
  expect(fixture.locked()).toBe(false)
  if (scenario.startsWith("actions-")) expect(fixture.report()).toContain('"verdict": "error"')
}))
