import { checks, controller, planner } from "../../../../.github/scripts/config.ts"
import { expect, it } from "@effect/vitest"
import { parseConventionalCommits } from "release-please/build/src/commit.js"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"
import { body, expectSquash, title } from "./squash.ts"

type MergeFixture = ReturnType<typeof localCiFixture>

function expectCandidateChecks(fixture: MergeFixture, calls: readonly string[]) {
  const digest = "6518589475f8740b28ecd7773a3d1be2792b0e1b4a3c47396141166e124914e6"
  const path = ".github/workflows/ci.yml"
  const scripts = ".github/scripts"
  const inspect = JSON.stringify(["git", "-c", "core.hooksPath=/dev/null", "ls-tree", "-z", fixture.head,
    "--", "_github/workflows/ci.yml", ".github/workflows/ci.yml"])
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
    ["bun", "run", `${scripts}/affected/select.ts`, planner.selectionFlag, fixture.comparison, fixture.head],
    ["bun", "run", `${scripts}/check/run.ts`, checks.affected],
  ].map((args) => JSON.stringify(args)))
  expect(fixture.report()).toContain(`"workflowPath": "${path}"`)
  expect(fixture.report()).toContain(`"workflowSha256": "${digest}"`)
  expect(fixture.log()).toContain(`Verified candidate workflow ${path} SHA-256 ${digest}`)
  expect(fixture.report()).toContain(`"head": "${fixture.head}"`)
  expect(fixture.report()).toContain(`"target": "${fixture.target}"`)
  expect(fixture.report()).toContain(`"main": "${fixture.main}"`)
  expect(fixture.report()).toContain(`"comparison": "${fixture.comparison}"`)
  expect(fixture.report()).toContain(`"controller": "${fixture.main}"`)
  expect(calls.filter((line) => line.includes('"--summarize"'))).toEqual([
    '["bunx","turbo","run","@scope/web#test","--only","--cache=local:w","--summarize"]',
    '["bunx","turbo","run","@scope/web#build","--only","--cache=local:w","--summarize"]',
  ])
  expect(fixture.calls()).not.toContain('"--affected"')
  expect(calls.filter((line) => line.startsWith('["scm"'))).toEqual([
    JSON.stringify(["scm", fixture.comparison, fixture.head]),
  ])
  expect(fixture.report()).toContain('"step": "verify before merge"')
  expect(fixture.log()).toContain("✓  1 ci-browser-smoke/extension.SPEC.ts")
  expect(fixture.calls()).not.toContain('["bun","run","test:ci-browser"]')
  expect(fixture.report()).toContain('"verdict": "success"')
  expect(fixture.report()).toContain('"platform": "Darwin test arm64"')
  for (const command of ["git", "bun", "bunx", "node", "docker", "descendant"]) {
    expect(fixture.calls()).toContain(`credential-free ${command}\n`)
  }
  expect(fixture.calls()).toContain("trusted publisher authenticated")
}

function expectPublication(fixture: MergeFixture, calls: readonly string[]) {
  const pending = calls.findIndex(line => line.includes("state=pending"))
  expect(pending).toBeGreaterThanOrEqual(0)
  expect(calls.filter(line => line.includes("state=success"))).toHaveLength(1)
  const success = calls.findIndex((line) => line.includes("state=success"))
  const finalCheck = calls.findIndex((line, index) => index > success && line.includes('"ls-remote"'))
  expect(success).toBeGreaterThan(pending)
  expect(finalCheck).toBeGreaterThan(success)
}

function expectLegacyRelease(fixture: MergeFixture, calls: readonly string[]) {
  const release = fixture.releaseLog()
  const finalCheck = calls.findIndex(line => line.includes("/jobs?filter=latest"))
  const merge = calls.findIndex((line) => line.startsWith('["gh","pr","merge"'))
  const readback = calls.findIndex((line) => line.includes("state,mergeCommit"))
  expect(finalCheck).toBeGreaterThan(0)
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
}

it.effect("retains the local diagnostic checks and status publication without merging", () =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, "ordinary-audit")
    const result = fixture.diagnostic()
    expect(result.status, result.stderr).toBe(0)
    expect(fixture.calls()).not.toContain('"pr","merge"')
    const calls = fixture.calls().split("\n")
    expect(fixture.calls()).not.toContain('["gh","run"')
    const browser = calls.filter(line => line.startsWith('["bun","run","browser"'))
    expect(browser).toHaveLength(2)
    expect(browser[0]).toContain("ci-browser-smoke")
    expect(browser[0]).toContain("--grep-invert")
    expect(browser[1]).toContain("ci-browser-smoke")
    expect(browser[1]).not.toContain("--grep-invert")
    expectCandidateChecks(fixture, calls)
    expectPublication(fixture, calls)
    expect(fixture.workspaces()).toEqual([])
    expect(fixture.locked()).toBe(false)
  }))

it.effect("retains release recovery for a legacy release layout", () =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, "ordinary-audit")
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    expectLegacyRelease(fixture, fixture.calls().split("\n"))
    expectSquash(fixture)
    const commits = parseConventionalCommits([{ sha: fixture.merged, message: `${title}\n\n${body}` }])
    expect(commits.map(commit => commit.type)).toEqual(["fix"])
    const evidence = [fixture.log(), fixture.report(), fixture.calls(), fixture.releaseLog(), result.stdout, result.stderr].join("")
    for (const secret of [...Object.values(fixture.credentials), fixture.releaseToken,
      "fake-authenticated-gh-session", "fake-owner-helper"]) {
      expect(evidence.includes(secret)).toBe(false)
    }
    expect(fixture.workspaces()).toEqual([])
    expect(fixture.releaseWorkspaces()).toEqual([])
    expect(fixture.locked()).toBe(false)
  }))

it.effect.each(["actions", "actions-no-browser", "actions-no-install", "actions-no-verify"])(
  "requires exactly the selected hosted jobs and skips local release for %s", scenario => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expectSquash(fixture)
  const url = "https://github.com/EggProject/easter-review-desk/actions/runs/24/attempts/1"
  expect(result.stdout).toContain(url)
  expect(fixture.log()).toContain(url)
  expect(JSON.parse(fixture.report())).toMatchObject({ hosted: { id: 24, attempt: 1, url } })
  expect(fixture.calls()).not.toMatch(/statuses\/|"bundle"|"clone"|"docker"|"bun"|"bunx"|check\.mts/u)
  const calls = fixture.calls().split("\n")
  const job = calls.findIndex(line => line.includes("/jobs?filter=latest"))
  const last = calls.findLastIndex(line => line.includes("/actions/runs?event="))
  expect(job).toBeGreaterThan(0)
  expect(last).toBeGreaterThan(job)
  expect(calls.findIndex(line => line.includes('"pr","merge"'))).toBeGreaterThan(last)
  expect(fixture.workspaces()).toEqual([])
  expect(fixture.releaseWorkspaces()).toEqual([])
  expect(fixture.locked()).toBe(false)
  expect(result.stdout).toContain(`merged as ${fixture.merged}`)
  expect(fixture.releaseLog()).toContain("Skipped local release: landed main uses the hosted .github release workflow")
  expect(fixture.calls()).not.toContain(fixture.authCall)
  expect(fixture.releaseProcesses()).toEqual([])
}))

it.effect("inspects and squashes a direct version PR without CI", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "version")
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expectSquash(fixture, "chore(main): release 1.2.3")
  expect(fixture.calls()).not.toMatch(/statuses\/|"bundle"|"clone"|"docker"|"bun"|check\.mts/u)
  expect(fixture.log()).toContain("Verified version PR 1.2.3")
  expect(fixture.report()).toContain('"ci": false')
  expect(result.stdout).not.toContain("local CI")
  expect(fixture.calls()).not.toContain("/actions/runs")
  expect(fixture.releaseProcesses()).toEqual([])
  expect(fixture.releaseLog()).toContain("Skipped local release")
}))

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
  const { status, stderr } = fixture.merge()
  const calls = fixture.calls()
  expect(status, stderr).toBe(1)
  expect(stderr).toContain(diagnostic)
  expect(calls).not.toContain('["gh","pr","merge"')
  expect(calls).not.toContain(fixture.authCall)
  expect(fixture.releaseProcesses()).toEqual([])
  expect(fixture.locked()).toBe(false)
}))

it.effect("checks the original target and squashes only the tested head when main advances before fetch", () =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, "main-before-fetch")
    expect(fixture.target).not.toBe(fixture.main)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    const report = fixture.report()
    for (const field of ["initialTarget", "controller", "target"]) {
      expect(report).toContain(`"${field}": "${fixture.target}"`)
    }
    expect(report).toContain(`"main": "${fixture.main}"`)
    expect(report).toContain(`"comparison": "${fixture.comparison}"`)
    expect(report).toContain("/actions/runs/24/")
    const calls = fixture.calls().split("\n")
    const check = calls.findIndex(line => line.includes("/jobs?filter=latest"))
    expect(check).toBeGreaterThanOrEqual(0)
    expect(calls.findIndex(line => line.startsWith('["gh","pr","merge"'))).toBeGreaterThan(check)
    expectSquash(fixture)
    expect(result.stdout).toContain(`merged as ${fixture.merged}`)
  }))

it.effect.each(["target-changed", "main-changed", "title-target-changed"])(
  "squashes only the tested head after %s", scenario => withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    expectSquash(fixture)
    expect(result.stdout).toContain(`merged as ${fixture.merged}`)
    expect(fixture.report()).toContain(`"target": "${fixture.target}"`)
    expect(fixture.report()).toContain(`"main": "${fixture.main}"`)
  }))

it.effect("trusts controller A when UNKNOWN at A becomes MERGEABLE at B", () => withProcessFixture(root => {
  const fixture = localCiFixture(root, "main-during-poll")
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expectSquash(fixture)
  expect(fixture.calls().split("\n").filter(line => line.startsWith('["merge delay"'))).toEqual([
    JSON.stringify(["merge delay", controller.mergeDelayMs]),
  ])
  for (const field of ["initialTarget", "controller"]) expect(fixture.report()).toContain(`"${field}": "${fixture.target}"`)
  for (const field of ["target", "main"]) expect(fixture.report()).toContain(`"${field}": "${fixture.main}"`)
}))

it.effect("runs package tests without a serial limit for the reviewed parallel workflow", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "workflow-parallel")
  const result = fixture.diagnostic()
  expect(result.status, result.stderr).toBe(0)
  expect(fixture.calls().split("\n")).toContain(
    '["bunx","turbo","run","@scope/web#test","--only","--cache=local:w","--summarize"]',
  )
  expect(fixture.calls()).not.toContain("--concurrency=1")
  expect(fixture.calls()).not.toContain('"pr","merge"')
}))

it.effect.each(["auto-created", "auto-updated", "auto-unchanged", "auto-tag"])(
  "checks exact merge commands and release phases for %s", scenario => withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const { status, stderr, stdout } = fixture.merge()
    expect(status, stderr).toBe(0)

    const calls = fixture.calls()
    expect(calls.match(/"pr","merge"/gu)).toHaveLength(2)
    expect(calls).not.toContain("statuses/")
    const events = calls.split("\n")
    const discovery = events.findIndex(event => event.startsWith('["gh","pr","list"'))
    expect(discovery).toBeGreaterThan(0)
    const ordinary = events.slice(0, discovery)
    const version = events.slice(discovery)
    const merges = (lines: string[]) => lines.filter(line => line.startsWith('["gh","pr","merge"'))
    expect(merges(ordinary)).toEqual([JSON.stringify([
      "gh", "pr", "merge", "17", "--squash", "--match-head-commit", fixture.head,
      "--repo", "EggProject/easter-review-desk", "--subject", title, "--body", body,
    ])])
    expect(merges(version)).toEqual([JSON.stringify([
      "gh", "pr", "merge", "18", "--squash", "--match-head-commit", "1".repeat(40),
      "--repo", "EggProject/easter-review-desk", "--subject", "chore(main): release 1.2.3", "--body", "Pull request #18",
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
        expect(run.report).toContain("/actions/runs/24/")
      } else {
        expect(run.report).toContain('"ci": false')
        expect(run.report).toContain(`"controller": "${fixture.main}"`)
        expect(run.report).toContain(`"main": "${fixture.merged}"`)
        expect(run.log).toContain("Verified version PR 1.2.3")
      }
    }
    expect(fixture.locked()).toBe(false)
    expect(fixture.releaseWorkspaces()).toEqual([])
  }))
