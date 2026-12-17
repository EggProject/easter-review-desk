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
  expect(recoveryCalls).not.toMatch(/statuses\/|\["gh","pr",|\["(?:bun|docker|bunx)"/u)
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
  { scenario: "", layout: ".github", exit: 0, message: "Skipped local release" },
  { scenario: "release-both", layout: "_github", exit: 2, message: "ambiguous release workflow layout" },
  { scenario: "release-neither", layout: "_github", exit: 2, message: "ambiguous release workflow layout" },
] as const)("applies the same workflow guard during standalone recovery %#", ({ scenario, layout, exit, message }) =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, scenario, layout)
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
