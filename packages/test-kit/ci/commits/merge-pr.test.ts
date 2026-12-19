import { expect, it } from "@effect/vitest"
import { spawnSync } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseConventionalCommits } from "release-please/build/src/commit.js"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

const title = "fix(ci): preserve the user's resolution (#427)"
const body = "Pull request #17"

function expectSquash(fixture: ReturnType<typeof localCiFixture>, subject = title): void {
  expect(fixture.calls().split("\n").filter((line) => line.startsWith('["gh","pr","merge"'))).toEqual([
    JSON.stringify(["gh", "pr", "merge", "17", "--squash", "--match-head-commit", fixture.head,
      "--repo", "EggProject/easter-review-desk-mcp", "--subject", subject, "--body", body]),
  ])
}

it.effect("runs local CI before squash merging the inspected head", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root)
  const digest = "cbba4494382eba884e110e163a1e641687695219276a41c2e9b6bccbacab5278"
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain(`merged as ${fixture.merged}`)
  expectSquash(fixture)
  expect(parseConventionalCommits([{ sha: fixture.merged, message: `${title}\n\n${body}` }])
    .map(({ type }) => type)).toEqual(["fix"])
  expect(fixture.calls()).not.toContain('["gh","run"')
  expect(fixture.calls()).toContain("state=pending")
  expect(fixture.calls()).toContain("state=success")
  const path = "_github/workflows/ci.yml"
  const scripts = "_github/scripts"
  const calls = fixture.calls().split("\n")
  const inspect = JSON.stringify(["git", "-c", "core.hooksPath=/dev/null", "ls-tree", "-z", fixture.head,
    "--", ".github/workflows/ci.yml", "_github/workflows/ci.yml"])
  const read = JSON.stringify(["git", "-c", "core.hooksPath=/dev/null", "show", `${fixture.head}:${path}`])
  const bundle = calls.findIndex((line) => line.startsWith('["git","-c","core.hooksPath=/dev/null","bundle","create"'))
  expect(calls).toContain(inspect)
  expect(calls).toContain(read)
  expect(calls.indexOf(inspect)).toBeLessThan(calls.indexOf(read))
  expect(calls.indexOf(read)).toBeLessThan(bundle)
  expect(calls.filter((line) => /"(?:\.github|_github)\/scripts\//u.test(line))).toEqual([
    ["bun", "run", `${scripts}/affected/select.ts`, "--plan", fixture.comparison, fixture.head],
    ["bun", "run", `${scripts}/affected/browser-plan.ts`, fixture.comparison, fixture.head],
    ["node", `${scripts}/commits/check.mts`, fixture.target, fixture.head],
    ["bun", "run", `${scripts}/affected/select.ts`, fixture.comparison, fixture.head],
    ["bun", "run", `${scripts}/check/run.ts`, "ci-affected"],
  ].map((args) => JSON.stringify(args)))
  expect(fixture.report()).toContain(`"workflowPath": "${path}"`)
  expect(fixture.report()).toContain(`"workflowSha256": "${digest}"`)
  expect(fixture.log()).toContain(`Verified candidate workflow ${path} SHA-256 ${digest}`)
  expect(fixture.report()).toContain(`"head": "${fixture.head}"`)
  expect(fixture.report()).toContain(`"target": "${fixture.target}"`)
  expect(fixture.report()).toContain(`"main": "${fixture.main}"`)
  expect(fixture.report()).toContain(`"comparison": "${fixture.comparison}"`)
  expect(fixture.report()).toContain(`"controller": "${fixture.main}"`)
  expect(fixture.calls().split("\n").filter((line) => line.includes('"--summarize"'))).toEqual([
    '["bunx","turbo","run","@scope/web#test","--only","--cache=local:w","--summarize","--concurrency=1"]',
    '["bunx","turbo","run","@scope/web#build","--only","--cache=local:w","--summarize"]',
  ])
  expect(fixture.calls()).not.toContain('"--affected"')
  expect(fixture.calls().split("\n").filter((line) => line.startsWith('["scm"'))).toEqual([
    JSON.stringify(["scm", fixture.comparison, fixture.head]),
  ])
  expect(fixture.report()).toContain('"step": "verify before merge"')
  expect(fixture.log()).toContain("✓  1 ci-browser-smoke/extension.SPEC.ts")
  expect(fixture.calls()).toContain('["bun","run","test:ci-browser"]')
  expect(fixture.report()).toContain('"verdict": "success"')
  expect(fixture.report()).toContain('"platform": "Darwin test arm64"')
  for (const command of ["git", "bun", "bunx", "node", "docker", "descendant"]) {
    expect(fixture.calls()).toContain(`credential-free ${command}\n`)
  }
  expect(fixture.calls()).toContain("trusted publisher authenticated")
  const release = fixture.releaseLog()
  const success = calls.findIndex((line) => line.includes("state=success"))
  const finalCheck = calls.findIndex((line, index) => index > success && line.includes('"ls-remote"'))
  const merge = calls.findIndex((line) => line.startsWith('["gh","pr","merge"'))
  const readback = calls.findIndex((line) => line.includes("state,mergeCommit"))
  expect(success).toBeGreaterThanOrEqual(0)
  expect(finalCheck).toBeGreaterThan(success)
  expect(merge).toBeGreaterThan(finalCheck)
  expect(readback).toBeGreaterThan(merge)
  expect(calls.indexOf(fixture.authCall)).toBeGreaterThan(readback)
  expect(fixture.releaseProcesses()).toHaveLength(2)
  const [publish = "", create = ""] = fixture.releaseProcesses()
  expect(publish).toContain('"github-release"')
  expect(create).toContain('"release-pr"')
  expect(calls.indexOf(publish)).toBeGreaterThan(calls.indexOf(fixture.authCall))
  expect(calls.indexOf(create)).toBeGreaterThan(calls.indexOf(publish))
  expect(release).toContain("github-release exit 0")
  expect(release).toContain("release-pr exit 0")
  expect(release).toContain("No release changes")
  expect(release).toContain("release stdout [redacted]")
  expect(release).toContain("release stderr [redacted]")
  expect(release).toContain(fixture.merged)
  const evidence = fixture.log() + fixture.report() + fixture.calls() + release + result.stdout + result.stderr
  for (const credential of [...Object.values(fixture.credentials), fixture.releaseToken,
    "fake-authenticated-gh-session", "fake-owner-helper"]) {
    expect(evidence.includes(credential)).toBe(false)
  }
  expect(fixture.workspaces()).toEqual([])
  expect(fixture.releaseWorkspaces()).toEqual([])
  expect(fixture.locked()).toBe(false)
}), 25_000)

it.effect("skips local release after merge when both revisions use the hosted release workflow", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "release-hosted")
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain(`merged as ${fixture.merged}`)
  expect(fixture.releaseLog()).toContain("Skipped local release: landed main uses the hosted .github release workflow")
  expect(fixture.calls()).not.toContain(fixture.authCall)
  expect(fixture.releaseProcesses()).toEqual([])
}), 25_000)

it.effect("inspects and squashes a direct version PR without CI", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "version")
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expectSquash(fixture, "chore(main): release 1.2.3")
  expect(fixture.calls()).not.toMatch(/statuses\/|"bundle"|"clone"|"docker"|"bun"|check\.mts/u)
  expect(fixture.log()).toContain("Verified version PR 1.2.3")
  expect(fixture.report()).toContain('"ci": false')
  expect(result.stdout).not.toContain("local CI")
  expect(fixture.releaseProcesses()).toHaveLength(1)
  expect(fixture.releaseProcesses()[0]).toContain('"github-release"')
}), 25_000)

it.effect.each([
  { scenario: "override", diagnostic: "without a release-please commit override" },
  { scenario: "retargeted", diagnostic: "changed while reading the title" },
  { scenario: "bad-title", diagnostic: "commitlint failed" },
  { scenario: "empty-title", diagnostic: "invalid PR title" },
  { scenario: "title-conflict", diagnostic: "is not mergeable" },
  { scenario: "title-head-changed", diagnostic: "changed while reading the title" },
  { scenario: "title-branch-changed", diagnostic: "changed while reading the title" },
])("rejects $scenario before merging", ({ scenario, diagnostic }) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain(diagnostic)
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.calls()).not.toContain(fixture.authCall)
}), 25_000)

it.effect.each(["main-before-fetch", "target-changed", "main-changed", "title-target-changed"])(
  "squashes only the tested head after %s", scenario => withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    expectSquash(fixture)
    expect(result.stdout).toContain(`merged as ${fixture.merged}`)
    expect(fixture.report()).toContain(`"target": "${fixture.target}"`)
    expect(fixture.report()).toContain(`"main": "${fixture.main}"`)
  }), 25_000)

it.effect("trusts controller A when UNKNOWN at A becomes MERGEABLE at B", () => withProcessFixture(root => {
  const fixture = localCiFixture(root, "main-during-poll")
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expectSquash(fixture)
  for (const field of ["initialTarget", "controller"]) expect(fixture.report()).toContain(`"${field}": "${fixture.target}"`)
  for (const field of ["target", "main"]) expect(fixture.report()).toContain(`"${field}": "${fixture.main}"`)
}), 25_000)

it.effect.each(["empty", "mismatched", "multiple", "invalid"])("leaves an %s lock intact", scenario => withProcessFixture(root => {
  const fixture = localCiFixture(root, "no-install")
  const lock = join(root, ".local/state/review-desk/local-ci/merge.lock")
  mkdirSync(lock, { recursive: true, mode: 0o700 })
  if (scenario === "invalid") writeFileSync(join(lock, "0"), "0")
  if (scenario === "mismatched") writeFileSync(join(lock, "2147483647"), "1")
  if (scenario === "multiple") {
    writeFileSync(join(lock, "2147483647"), "2147483647")
    writeFileSync(join(lock, "other"), "other")
  }
  const before = readdirSync(lock)
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("could not acquire the exclusive merge lock")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(readdirSync(lock)).toEqual(before)
}), 25_000)

it.effect.each([
  { phase: "acquisition", after: 'writeFileSync(next, owner, { flag: "wx", mode: 0o600 })' },
  { phase: "legacy takeover", after: "renameSync(lock, retired)" },
  { phase: "PID takeover", after: "renameSync(next, lock)" },
  { phase: "cleanup", after: "unlinkSync(lock)" },
])("recovers after SIGKILL during $phase", ({ phase, after }) => withProcessFixture(root => {
  const fixture = localCiFixture(root, "lock-interruption")
  const lock = join(root, ".local/state/review-desk/local-ci/merge.lock")
  if (phase === "legacy takeover" || phase === "PID takeover") {
    const exited = spawnSync(process.execPath, ["-e", "process.exit(0)"])
    expect(exited.status).toBe(0)
    if (phase === "legacy takeover") fixture.holdLock(exited.pid)
    else {
      mkdirSync(join(lock, ".."), { recursive: true, mode: 0o700 })
      writeFileSync(lock, String(exited.pid))
    }
  }
  const interrupted = fixture.interruptLock(after)
  expect(interrupted.signal, interrupted.stderr).toBe("SIGKILL")
  if (phase === "PID takeover") expect(readFileSync(lock, "utf8")).toBe(String(interrupted.pid))
  else expect(fixture.locked()).toBe(false)
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expectSquash(fixture)
  expect(fixture.locked()).toBe(false)
}), 25_000)

it.effect("reclaims a dead owner's lock and releases it after merging", () => withProcessFixture(root => {
  const fixture = localCiFixture(root, "no-install")
  const exited = spawnSync(process.execPath, ["-e", "process.exit(0)"])
  expect(exited.status).toBe(0)
  fixture.holdLock(exited.pid)
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expectSquash(fixture)
  expect(fixture.locked()).toBe(false)
}), 25_000)

it.effect("leaves a live owner's PID file intact", () => withProcessFixture(root => {
  const fixture = localCiFixture(root, "no-install")
  const state = join(root, ".local/state/review-desk/local-ci")
  mkdirSync(state, { recursive: true, mode: 0o700 })
  const lock = join(state, "merge.lock")
  writeFileSync(lock, String(process.pid))
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("could not acquire the exclusive merge lock")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(readFileSync(lock, "utf8")).toBe(String(process.pid))
}), 25_000)

it.effect("leaves a live owner's lock intact", () => withProcessFixture(root => {
  const fixture = localCiFixture(root, "no-install")
  fixture.holdLock(process.pid)
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("could not acquire the exclusive merge lock")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.locked()).toBe(true)
}), 25_000)

const invalidPr = "must be open, non-draft, mergeable"
const changed = "PR head or source branch changed"
const drift = "ci.yml differs"
const evidenceError = "could not retain local CI evidence"
const rejected = {
  closed: invalidPr, draft: invalidPr, conflict: invalidPr, fork: invalidPr, "invalid-sha": "invalid PR head SHA",
  "head-changed": changed, "target-branch-changed": invalidPr,
  "bad-plan": "invalid affected install", "invalid-matrix": "invalid browser group",
  "commit-failed": "commit check exited 1", "missing-tool": "commit check could not run",
  interrupted: "SIGTERM", "docker-unavailable": "inspect validation Docker could not run",
  "status-failed": "could not confirm success", foreign: "could not confirm success",
  "evidence-failed": evidenceError, "log-failed": evidenceError, "late-log": evidenceError,
  "browser-failed": "browser-1 tests exited 1", symlink: "symlink in browser artifact path",
  skipped: "missing passing headed MV3", absent: "missing passing headed MV3",
  omitted: "required local CI steps are incomplete", expired: "approved bootstrap", "wrong-approval": "approved bootstrap",
  older: "commit check exited 1", hosted: "commit check exited 1",
}

it.effect.each([
  { layout: "both", scenario: "", diagnostic: "forbidden hosted CI workflow" },
  { layout: ".github", scenario: "", diagnostic: "forbidden hosted CI workflow" },
  { layout: "neither", scenario: "", diagnostic: "candidate is missing _github/workflows/ci.yml" },
  { layout: "_github", scenario: "workflow-tree-error", diagnostic: "cannot inspect tree" },
  { layout: "_github", scenario: "workflow-symlink", diagnostic: "tracked regular file" },
  { layout: "_github", scenario: "workflow-malformed", diagnostic: "malformed candidate workflow tree entry" },
  { layout: "_github", scenario: "workflow-read-error", diagnostic: "cannot read workflow blob" },
  ...["workflow-crossed", "workflow-byte", "workflow-command", "workflow-condition", "workflow-browser"]
    .map((scenario) => ({ layout: "_github" as const, scenario, diagnostic: drift })),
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
    expect(calls).toContain("state=error")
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
  }), 25_000)

it.effect.each(Object.entries(rejected).map(([scenario, diagnostic]) => ({ scenario, diagnostic })))("refuses to merge on $scenario", ({ scenario, diagnostic }) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status, result.stdout).not.toBe(0)
  expect(result.stderr).toContain(diagnostic)
  const calls = fixture.calls()
  expect(calls).not.toContain('["gh","pr","merge"')
  expect(calls).not.toContain(fixture.authCall)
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
    expect(calls).toContain('["bunx","turbo","run","@scope/web#lint"')
    expect(calls).not.toContain('["bunx","turbo","run","@scope/web#typecheck"')
  }
  if (scenario === "symlink") expect(() => fixture.artifact("trace.zip")).toThrow()
  if (scenario === "browser-failed") {
    expect(calls).toContain('["bun","run","browser","image-pair"')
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
  expectSquash(fixture)
}), 25_000)

it.effect("rejects an invalid PR number before calling GitHub", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root)
  const result = fixture.merge("--auto")
  expect(result.status).not.toBe(0)
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("usage: bun _github/scripts/commits/merge-pr.ts")
  expect(result.stderr).toContain('REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)"')
  expect(result.stdout + result.stderr).not.toContain(fixture.credentials.REVIEW_DESK_CI_STATUS_TOKEN)
  expect(fixture.calls()).toBe("")
}), 25_000)

it.effect.each(["merged-state", "merged-sha"])("fails merge readback on %s", (scenario) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain(scenario === "merged-state" ? "could not confirm PR #17 is MERGED" : "invalid resulting commit SHA")
  expect(result.stdout).not.toContain("merged as")
  expectSquash(fixture)
  expect(fixture.calls()).not.toContain(fixture.authCall)
}), 25_000)

it.effect("uses the tested SHA when GitHub rejects a push racing the final readback", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "merge-race")
  const result = fixture.merge()
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain("head SHA did not match")
  expectSquash(fixture)
  expect(fixture.calls()).not.toContain("state,mergeCommit")
  expect(fixture.calls()).not.toContain(fixture.authCall)
}), 25_000)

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
  }), 25_000)

it.effect("rejects a branch change on the final PR read after publishing success", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "no-install", "_github", [{}, {}, { headRefName: "replacement" }])
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("changed; rerun local CI")
  expect(fixture.calls()).toContain("state=success")
  expect(fixture.report()).toContain('"verdict": "error"')
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.calls()).not.toContain(fixture.authCall)
}), 25_000)

it.effect.each(["auto-created", "auto-updated", "auto-unchanged", "auto-tag"])(
  "merges and publishes one discovered version PR for %s", scenario => withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const { status, stderr, stdout } = fixture.merge()
    expect(status, stderr).toBe(0)

    const calls = fixture.calls()
    expect(calls.match(/"pr","merge"/gu)).toHaveLength(2)
    expect(calls.match(/state=success/gu)).toHaveLength(1)
    const events = calls.split("\n")
    const discovery = events.findIndex(event => event.startsWith('["gh","pr","list"'))
    expect(discovery).toBeGreaterThan(0)
    const ordinary = events.slice(0, discovery)
    const version = events.slice(discovery)
    const merges = (lines: string[]) => lines.filter(line => line.startsWith('["gh","pr","merge"'))
    expect(merges(ordinary)).toEqual([JSON.stringify([
      "gh", "pr", "merge", "17", "--squash", "--match-head-commit", fixture.head,
      "--repo", "EggProject/easter-review-desk-mcp", "--subject", title, "--body", body,
    ])])
    expect(merges(version)).toEqual([JSON.stringify([
      "gh", "pr", "merge", "18", "--squash", "--match-head-commit", "1".repeat(40),
      "--repo", "EggProject/easter-review-desk-mcp", "--subject", "chore(main): release 1.2.3", "--body", "Pull request #18",
    ])])
    expect(version.join("\n")).not.toMatch(/statuses\/|"bundle"|"clone"|"docker"|"bun"|"bunx"|"checkout"/u)
    const phases = (lines: string[]) => lines.filter(line => line.startsWith("verified private release token file for "))
      .map(line => line.split(" ").at(-1))
    expect(phases(ordinary)).toEqual(["github-release", "release-pr"])
    expect(phases(version)).toEqual(["github-release"])

    const runs = fixture.runs()
    expect(runs).toHaveLength(2)
    for (const [pr, landed] of [["17", fixture.merged], ["18", "f".repeat(40)]] as const) {
      const run = runs.find(item => item.report.includes(`"pr": "${pr}"`))
      if (!run) throw new Error(`Missing run for PR #${pr}`)
      expect(run.report).toContain(run.name)
      expect(run.report).toContain('"verdict": "success"')
      expect(stdout).toContain(run.name)
      expect(run.log).toContain(`PR #${pr} merged as ${landed}`)
      if (pr === "17") {
        expect(ordinary).toContain(JSON.stringify([
          "gh", "api", "--method", "POST", `repos/EggProject/easter-review-desk-mcp/statuses/${fixture.head}`,
          "-f", "state=success", "-f", "context=local-ci", "-f", `description=Local CI success (${run.name})`,
        ]))
      } else {
        expect(run.report).toContain('"ci": false')
        expect(run.report).toContain(`"controller": "${fixture.main}"`)
        expect(run.report).toContain(`"main": "${fixture.merged}"`)
        expect(run.log).toContain("Verified version PR 1.2.3")
      }
    }
    expect(fixture.locked()).toBe(false)
    expect(fixture.releaseWorkspaces()).toEqual([])
  }), 25_000)

it.effect.each(["auto-ambiguous", "auto-error", "auto-fork", "auto-draft", "auto-branch",
  "auto-controller", "auto-main", "auto-after-discovery", "auto-stale", "auto-head", "auto-target", "auto-title", "auto-label", "auto-unconfirmed"])(
  "retains ordinary merge on %s", scenario => withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(2)
    if (scenario === "auto-after-discovery") expect(result.stderr).toContain("version PR target changed before inspection")
    if (scenario === "auto-controller") expect(result.stderr).toContain("trusted controller revision changed")
    expect(fixture.calls().match(/"pr","merge"/gu)).toHaveLength(scenario === "auto-unconfirmed" ? 2 : 1)
    expect(fixture.runs().some(run => run.log.includes("merged as " + fixture.merged))).toBe(true)
    expect(fixture.calls().match(/verified private release token file for github-release/gu)).toHaveLength(1)
  }), 25_000)

it.effect.each(["auto-author", "auto-committer", "auto-unlinked", "auto-ref"])(
  "rejects %s before version inspection", scenario => withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("release-please identity")
    expect(fixture.calls()).not.toContain('"pr","view","18"')
    expect(fixture.calls().match(/state=pending/gu)).toHaveLength(1)
    expect(fixture.calls().match(/"pr","merge"/gu)).toHaveLength(1)
    expect(fixture.runs()).toHaveLength(1)
  }), 25_000)

it.effect("uses landed controller changes without running version CI", () => withProcessFixture(root => {
  const fixture = localCiFixture(root, "auto-policy")
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  const calls = fixture.calls()
  const followup = calls.slice(calls.indexOf('["gh","pr","list"'))
  expect(followup).toContain('"checkout","--detach","' + fixture.merged + '"')
  expect(followup).toContain('"install","--frozen-lockfile","--ignore-scripts"')
  expect(followup).not.toMatch(/statuses\/|"bundle"|"clone"|"docker"|check\.mts/u)
  expect(followup).toContain('"pr","merge","18","--squash","--match-head-commit","' + "1".repeat(40) + '"')
  const version = fixture.runs().find(run => run.report.includes('"pr": "18"'))
  expect(version?.report).toContain('"controller": "' + fixture.merged + '"')
  expect(version?.report).toContain('"ci": false')
}), 25_000)

it.effect("runs package tests without a serial limit for the reviewed parallel workflow", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "workflow-parallel")
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expect(fixture.calls().split("\n")).toContain(
    '["bunx","turbo","run","@scope/web#test","--only","--cache=local:w","--summarize"]',
  )
  expect(fixture.calls()).not.toContain("--concurrency=1")
  expectSquash(fixture)
}))
