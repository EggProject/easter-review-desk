import { checks, controller, planner } from "../../../../.github/scripts/config.ts"
import { expect, it } from "@effect/vitest"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"
import { expectSquash } from "./squash.ts"

type MergeFixture = ReturnType<typeof localCiFixture>

function expectCandidateChecks(fixture: MergeFixture, calls: readonly string[]) {
  const digest = "a8a73cdc3429e1ffd95aecc73c394bba0b07bfe9c45686ebdd3918ea2d6c4cf4"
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

it.effect("keeps every credential out of the evidence of a merge", () =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, "ordinary-audit")
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    expectSquash(fixture)
    const evidence = [fixture.log(), fixture.report(), fixture.calls(), result.stdout, result.stderr].join("")
    for (const secret of [...Object.values(fixture.credentials),
      "fake-authenticated-gh-session", "fake-owner-helper"]) {
      expect(evidence.includes(secret)).toBe(false)
    }
    expect(fixture.workspaces()).toEqual([])
    expect(fixture.locked()).toBe(false)
  }))

it.effect.each(["actions", "actions-no-browser", "actions-no-install", "actions-no-verify"])(
  "requires exactly the selected hosted jobs for %s", scenario => withProcessFixture((root) => {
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
  const last = calls.findLastIndex(line => line.includes("/actions/workflows/ci.yml/runs?event="))
  expect(job).toBeGreaterThan(0)
  expect(last).toBeGreaterThan(job)
  expect(calls.findIndex(line => line.includes('"pr","merge"'))).toBeGreaterThan(last)
  expect(fixture.workspaces()).toEqual([])
  expect(fixture.locked()).toBe(false)
  expect(result.stdout).toContain(`merged as ${fixture.merged}`)
}))

it.effect.each([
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
