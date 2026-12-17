import { expect, it } from "@effect/vitest"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

it.effect("recovers a partial release under the exclusive lock without repeating the merge", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "release-pr-failure", "_github")
  expect(fixture.merge().status).toBe(2)
  const original = fixture.releaseLog()
  expect(original).toContain("github-release exit 0")
  expect(original).toContain("release-pr exit 23")
  const before = fixture.calls().length

  const result = fixture.recover()
  expect(result.status, result.stderr).toBe(0)
  const recoveryCalls = fixture.calls().slice(before)
  expect(recoveryCalls).not.toMatch(/statuses\/|\["gh","pr","merge"|\["(?:bun|docker|bunx)"/u)
  expect(fixture.releaseProcesses().slice(2)).toEqual([
    expect.stringContaining('"github-release"'), expect.stringContaining('"release-pr"'),
  ])
  expect(fixture.recoveryLog()).toContain(fixture.merged)
  expect(fixture.recoveryLog()).toContain("github-release exit 0")
  expect(fixture.recoveryLog()).toContain("release-pr exit 0")
  expect(fixture.releaseLog()).toBe(original)
  expect(fixture.releaseWorkspaces()).toEqual([])
  expect(fixture.locked()).toBe(false)
}), 25_000)

it.effect.each([
  { scenario: "release-hosted", exit: 0, message: "Skipped local release" },
  { scenario: "release-both", exit: 2, message: "ambiguous release workflow layout" },
  { scenario: "release-neither", exit: 2, message: "ambiguous release workflow layout" },
] as const)("applies the same workflow guard during standalone recovery %#", ({ scenario, exit, message }) =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.recover()
    expect(result.status, result.stderr).toBe(exit)
    expect(fixture.recoveryLog()).toContain(message)
    expect(fixture.calls()).not.toContain(fixture.authCall)
    expect(fixture.releaseProcesses()).toEqual([])
    expect(fixture.locked()).toBe(false)
  }), 25_000)

it.effect("refuses recovery while another operation holds the lock", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "", "_github")
  fixture.holdLock()
  const result = fixture.recover()
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("could not acquire the exclusive merge lock")
  expect(fixture.calls()).toBe("")
  expect(fixture.locked()).toBe(true)
}), 25_000)

it.effect("reports release-only failure with its own phase and log", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "recovery-failure", "_github")
  const result = fixture.recover()
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("Release failed in github-release")
  expect(fixture.recoveryLog()).toContain("github-release exit 23")
  expect(fixture.releaseProcesses()).toHaveLength(1)
  expect(fixture.releaseWorkspaces()).toEqual([])
  expect(fixture.locked()).toBe(false)
}), 25_000)

it.effect.each(["auto-interrupt", "auto-lost"])("reconciles %s after the second squash", scenario =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const initial = fixture.merge()
    expect(initial.status, initial.stderr).toBe(2)
    const before = fixture.calls().length
    const result = fixture.recover()
    expect(result.status, result.stderr).toBe(0)
    const resumed = fixture.calls().slice(before)
    expect(resumed).not.toContain('"pr","merge"')
    expect(resumed).not.toContain('"release-pr"')
    expect(resumed.includes('"github-release"')).toBe(scenario === "auto-interrupt")
    expect(fixture.recoveryLog()).toContain("releases/tag/v1.2.3 at " + "f".repeat(40))
  }), 25_000)

it.effect.each(["version-wrong-tag", "version-missing", "version-wrong-release"])("rejects %s", scenario =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(2)
    expect(fixture.releaseLog()).toContain(scenario === "version-missing" ? "missing release" :
      scenario === "version-wrong-release" ? "cannot confirm published" : "wrong tag target")
    expect(fixture.releaseProcesses()).toHaveLength(scenario === "version-wrong-tag" ? 0 : 1)
  }), 25_000)

it.effect("resumes discovery after an outage without repeating the ordinary squash", () =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, "auto-resume")
    expect(fixture.merge().status).toBe(2)
    const before = fixture.calls().length
    const result = fixture.recover()
    expect(result.status, result.stderr).toBe(0)
    const resumed = fixture.calls().slice(before)
    expect(resumed).not.toContain('"pr","merge","17"')
    expect(resumed).toContain('"pr","merge","18"')
    expect(fixture.runs()).toHaveLength(2)
  }), 25_000)
