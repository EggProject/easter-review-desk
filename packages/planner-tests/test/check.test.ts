import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { compareCoverage } from "../src/coverage.ts"
import { extensionTask, extensionTest, webTask, webTest } from "../src/client-fixture.ts"
import { main } from "../../../.github/scripts/check/run.ts"

it.effect("rejects an empty or unknown check name", () =>
  Effect.sync(() => {
    expect(main([])).toBe(2)
    expect(main(["unknown"])).toBe(2)
  }))

const clients = [{ owner: webTask, file: webTest }, { owner: extensionTask, file: extensionTest }]
const webOnly = clients.slice(0, 1)
const unexpected = { owner: "@easter-review-desk/deploy#test", file: "apps/deploy/test/control.test.ts" }

it.effect("names a client missing from both the plan and the passing report", () =>
  Effect.sync(() => {
    expect(() => { compareCoverage(clients, webOnly, webOnly) }).toThrow(
      "plan missing " + extensionTask + " " + extensionTest + "\nreport missing " + extensionTask + " " + extensionTest)
    expect(() => { compareCoverage(clients, clients, webOnly) }).toThrow("report missing " + extensionTask)
    expect(() => { compareCoverage(clients, webOnly, clients) }).toThrow("plan missing " + extensionTask)
    expect(() => { compareCoverage(clients, clients, [...clients, unexpected]) }).toThrow("report unexpected " + unexpected.owner)
    expect(() => { compareCoverage(clients, clients, [...clients, ...webOnly]) }).toThrow("report duplicate " + webTask)
    expect(() => { compareCoverage(clients, clients, [{ file: extensionTest, owner: webTask }, ...webOnly]) })
      .toThrow("report unexpected " + webTask + " " + extensionTest)
  }))
