import { expect, it } from "@effect/vitest"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

it.effect.each([
  ["version-human", "release-please identity"], ["version-author", "release-please identity"],
  ["version-commit-author", "release-please identity"], ["version-branch", "release-please identity"],
  ["version-unsigned", "release-please identity"],
  ["version-committer", "release-please identity"], ["version-setext", "matching changelog"],
  ["version-lock", "three regular"], ["version-workspace", "three regular"],
  ["version-edit", "version change"], ["version-mismatch", "version change"],
  ["version-invalid", "invalid release SemVer"], ["version-down", "must increase"], ["version-section", "matching changelog"],
  ["version-history", "matching changelog"], ["version-extra", "matching changelog"],
] as const)("blocks %s before authorization", ([scenario, message]) => withProcessFixture(root => {
  const fixture = localCiFixture(root, scenario)
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain(message)
  expect(fixture.calls()).not.toContain("statuses/")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
}))
