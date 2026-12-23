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
  expect(result.stderr).toContain("usage: bun .github/scripts/commits/merge-pr.ts")
  expect(result.stderr).not.toContain('REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)"')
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
}))

it.effect("uses the tested SHA when GitHub rejects a push racing the final readback", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "merge-race")
  const result = fixture.merge()
  expect(result.status).not.toBe(0)
  expect(result.stderr).toContain("head SHA did not match")
  expectSquash(fixture)
  expect(fixture.calls()).not.toContain("state,mergeCommit")
}))

it.effect("rejects a branch change on the final PR read before verifying Actions", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "no-install", ".github", [{}, {}, { headRefName: "replacement" }])
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("changed; rerun the check")
  expect(fixture.calls()).not.toContain("statuses/")
  expect(fixture.report()).toContain('"verdict": "error"')
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
}))
