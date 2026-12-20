import { expect, it } from "@effect/vitest"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

it.effect.each(["auto-created", "auto-updated", "auto-unchanged", "auto-tag"])(
  "merges and publishes one discovered version PR for %s", scenario => withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    const calls = fixture.calls()
    expect(calls.match(/"pr","merge"/gu)).toHaveLength(2)
    expect(calls).toContain('"pr","merge","18","--squash","--match-head-commit","' + "1".repeat(40) +
      '","--repo","EggProject/easter-review-desk-mcp","--subject","chore(main): release 1.2.3"')
    expect(calls.match(/state=success/gu)).toHaveLength(1)
    expect(calls.slice(calls.indexOf('["gh","pr","list"'))).not.toMatch(/statuses\/|"bundle"|"clone"|"docker"|"bun"|"checkout"/u)
    expect(calls.match(/verified private release token file for [\w-]+/gu)?.map(line => line.split(" ").at(-1)))
      .toEqual(["github-release", "release-pr", "github-release"])
    const runs = fixture.runs()
    expect(runs).toHaveLength(2)
    for (const run of runs) {
      expect(run.report).toContain(run.name)
      expect(run.report).toContain('"verdict": "success"')
      expect(run.log).toContain("merged as")
      expect(result.stdout).toContain(run.name)
    }
    const version = runs.find(run => run.report.includes('"pr": "18"'))
    expect(version?.report).toContain('"ci": false')
    expect(version?.report).toContain('"controller": "' + fixture.main + '"')
    expect(version?.report).toContain('"main": "' + fixture.merged + '"')
    expect(version?.log).toContain("Verified version PR 1.2.3")
    expect(version?.log).toContain("merged as " + "f".repeat(40))
    expect(fixture.locked()).toBe(false)
    expect(fixture.releaseWorkspaces()).toEqual([])
  }))

it.effect.each(["auto-branch", "auto-main"])("preserves the published ordinary revision when %s changes", scenario =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(2)
    const calls = fixture.calls().split("\n")
    const squashes = calls.filter(line => line.includes('"pr","merge"'))
    expect(squashes).toHaveLength(1)
    expect(squashes[0]).toContain(fixture.head)
    expect(calls.filter(line => line.includes("verified private release token file for github-release"))).toHaveLength(1)
    expect(calls.filter(line => line.includes("state=success"))).toHaveLength(1)
    const ordinary = fixture.runs().filter(run => run.log.includes("merged as " + fixture.merged))
    expect(ordinary).toHaveLength(1)
    expect(fixture.locked()).toBe(false)
  }))

it.effect.each(["auto-ambiguous", "auto-error", "auto-fork", "auto-draft",
  "auto-controller", "auto-after-discovery", "auto-stale", "auto-head", "auto-target", "auto-title", "auto-label", "auto-unconfirmed"])(
  "retains ordinary merge on %s", scenario => withProcessFixture(root => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(2)
    if (scenario === "auto-after-discovery") expect(result.stderr).toContain("version PR target changed before inspection")
    if (scenario === "auto-controller") expect(result.stderr).toContain("trusted controller revision changed")
    expect(fixture.calls().match(/"pr","merge"/gu)).toHaveLength(scenario === "auto-unconfirmed" ? 2 : 1)
    expect(fixture.runs().some(run => run.log.includes("merged as " + fixture.merged))).toBe(true)
    expect(fixture.calls().match(/verified private release token file for github-release/gu)).toHaveLength(1)
  }))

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
  }))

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
}))
