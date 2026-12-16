import { expect, it } from "@effect/vitest"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

it.effect.each([
  { scenario: "commit-failed", state: "failure" },
  { scenario: "bad-plan", state: "error" },
])("publishes $state for $scenario against the tested head", ({ scenario, state }) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  expect(fixture.merge().status).not.toBe(0)
  expect(fixture.calls()).toContain(`statuses/${fixture.head}`)
  expect(fixture.calls()).toContain("state=pending")
  expect(fixture.calls()).toContain(`state=${state}`)
  expect(fixture.calls()).not.toContain("state=success")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.report()).toContain(`"verdict": "${state}"`)
}), 25_000)
