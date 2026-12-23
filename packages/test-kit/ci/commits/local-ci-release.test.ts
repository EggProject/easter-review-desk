import { readFileSync } from "node:fs"
import { Effect } from "effect"
import { expect, it } from "@effect/vitest"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

it.effect("recovers a partial release under the exclusive lock without repeating the merge", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "release-pr-failure", ".github")
  const phases = (log: string) => log.match(/(?:github-release|release-pr) exit (?:[0-9]+|SIG[A-Z]+)/gu)
  const merge = fixture.merge()
  const original = fixture.releaseLog()
  expect(merge.status, merge.stderr).toBe(2)
  expect(phases(original)).toEqual(["github-release exit 0", "release-pr exit 23"])
  const calls = fixture.calls()
  const releases = fixture.releaseProcesses()
  expect(releases).toHaveLength(2)
  expect(fixture.locked()).toBe(false)

  const result = fixture.recover()
  const log = fixture.recoveryLog()
  expect(phases(log), result.stderr).toEqual(["github-release exit 0", "release-pr exit 0"])
  expect(result.status, result.stderr).toBe(0)
  expect(log).toContain(fixture.merged)
  expect(fixture.releaseProcesses().slice(releases.length)).toEqual([
    expect.stringContaining('"github-release"'), expect.stringContaining('"release-pr"'),
  ])
  const recovery = fixture.calls().slice(calls.length)
  expect(recovery).not.toMatch(/statuses\/|\["gh","pr","merge"|\["(?:bun|docker|bunx)"/u)
  expect(recovery.match(/verified private release token file for (?:github-release|release-pr)/gu)).toHaveLength(2)
  expect(fixture.releaseLog()).toBe(original)
  expect(fixture.releaseWorkspaces()).toEqual([])
  expect(fixture.locked()).toBe(false)
}))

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
  }))

it.effect("refuses recovery while another operation holds the lock", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "", ".github")
  fixture.holdLock()
  const result = fixture.recover()
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("could not acquire the exclusive merge lock")
  expect(fixture.calls()).toBe("")
  expect(fixture.locked()).toBe(true)
}))

it.effect("reports release-only failure with its own phase and log", () => withProcessFixture((root) => {
  const fixture = localCiFixture(root, "recovery-failure", ".github")
  const result = fixture.recover()
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("Release failed in github-release")
  expect(fixture.recoveryLog()).toContain("github-release exit 23")
  expect(fixture.releaseProcesses()).toHaveLength(1)
  expect(fixture.releaseWorkspaces()).toEqual([])
  expect(fixture.locked()).toBe(false)
}))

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
  }))

it.effect.each(["version-wrong-tag", "version-missing", "version-wrong-release"])("rejects %s", scenario =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(2)
    expect(fixture.releaseLog()).toContain(scenario === "version-missing" ? "missing release" :
      scenario === "version-wrong-release" ? "cannot confirm published" : "wrong tag target")
    expect(fixture.releaseProcesses()).toHaveLength(scenario === "version-wrong-tag" ? 0 : 1)
  }))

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
  }))

it.effect("uses the release GitHub App on pushes to main", () => Effect.sync(() => {
  const workflow = readFileSync(new URL("../../../../.github/workflows/release.yml", import.meta.url), "utf8")
  expect(workflow).toContain("on:\n  push:\n    branches: [main]")
  expect(workflow).toContain("github.ref == 'refs/heads/main'")
  expect(workflow).toContain("github.repository == 'EggProject/easter-review-desk'")
  expect(workflow).not.toContain("github.event.repository.private")
  expect(workflow).toMatch(/uses: actions\/create-github-app-token@[a-f0-9]{40}/u)
  expect(workflow).toContain("client-id: ${{ vars.RELEASE_APP_CLIENT_ID }}")
  expect(workflow).toContain("private-key: ${{ secrets.RELEASE_APP_PRIVATE_KEY }}")
  expect(workflow).toMatch(/uses: googleapis\/release-please-action@[a-f0-9]{40}/u)
  expect(workflow).toContain("token: ${{ steps.app-token.outputs.token }}")
  expect(workflow).toContain("target-branch: main")
}))
