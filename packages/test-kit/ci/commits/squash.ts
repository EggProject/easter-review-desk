import { expect } from "@effect/vitest"
import type { localCiFixture } from "./process-fixture.ts"

export const title = "fix(ci): preserve the user's resolution (#427)"
export const body = "Pull request #17"

export function expectSquash(fixture: ReturnType<typeof localCiFixture>, subject = title): void {
  expect(fixture.calls().split("\n").filter((line) => line.startsWith('["gh","pr","merge"'))).toEqual([
    JSON.stringify(["gh", "pr", "merge", "17", "--squash", "--match-head-commit", fixture.head,
      "--repo", "EggProject/easter-review-desk-mcp", "--subject", subject, "--body", body]),
  ])
}
