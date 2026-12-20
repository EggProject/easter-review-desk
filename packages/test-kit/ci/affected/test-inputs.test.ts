import { planner } from "../../../../_github/scripts/config.ts"
import { beforeAll, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readSelection } from "../../../../_github/scripts/commits/local-ci-plan.ts"
import { scopedFixture, select, selectAsync, withFixtureEffect } from "./fixture.ts"

it.effect.each(["ci", "integration", "test"])("keeps test-kit %s changes out of downstream tests", (folder) =>
  withFixtureEffect((fixture) => {
    fixture.write(`packages/test-kit/${folder}/example.test.ts`, "export {}")
    const head = fixture.commit(folder)
    const result = select(fixture.root, [fixture.head, head])
    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks.filter((id) => id.endsWith("#test"))).toEqual(["@easter-review-desk-mcp/test-kit#test"])
    expect(result.tasks).not.toContain("@easter-review-desk-mcp/test-kit#build")
  }))

const testOwners = {
  "packages/contract": "contract",
  "packages/mark-engine": "mark-engine",
  "apps/web": "web",
  "apps/extension": "extension",
  "apps/server": "server",
  "apps/mcp": "mcp",
}

for (const [folder, name] of Object.entries(testOwners)) describe(`test edits in ${folder}`, () => {
  const file = folder + "/test/capture/example.test.ts"
  const owner = "@easter-review-desk-mcp/" + name + "#test"
  let root: string
  let base: string
  let head: string
  beforeAll(() => Effect.gen(function* () {
    const fixture = yield* scopedFixture
    root = fixture.root
    base = fixture.head
    fixture.write(file, "export {}")
    head = fixture.commit(name)
  }))

  it.effect("schedules only the owning test task", () => Effect.sync(() => {
    const result = select(root, [base, head])
    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks.filter(task => task.endsWith("#test"))).toEqual([owner])
    expect(result.checks).toEqual([])
  }))

  it.effect("attributes the file to its own edit", () => Effect.promise(async () => {
    const result = await selectAsync(root, base, head)
    expect(result.status, result.stderr).toBe(0)
    expect(readSelection(result.stdout, [], base, head).files).toEqual([{ file, owner, reasons: [file] }])
  }))
})

it.effect("limits the reviewed workflow and commit fixture change to test-kit and CI checks", () =>
  withFixtureEffect((fixture) => {
    fixture.write("_github/merge.md", "Reviewed workflow")
    fixture.write("_github/scripts/commits/local-ci-workflow.ts", "export {}")
    for (const file of ["local-ci-workflow.test", "local-ci.test", "merge-pr.test", "process-fixture"]) {
      fixture.write(`packages/test-kit/ci/commits/${file}.ts`, "export {}")
    }
    fixture.write("packages/test-kit/ci/commits/local-ci.test.ts",
      'import "./process-fixture.ts"\nimport "../../../../_github/scripts/commits/local-ci-workflow.ts"')
    const head = fixture.commit("workflow and commit fixtures")
    const result = select(fixture.root, [planner.selectionFlag, fixture.head, head])
    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual(["lint", "test", "typecheck"].map((task) => `@easter-review-desk-mcp/test-kit#${task}`))
    expect(result.checks).toEqual([])
  }))

it.effect.each([
  ["packages/test-kit/src/effect/temp-folder.ts", ["mcp", "server", "test-kit"]],
  ["apps/web/src/components/example.tsx", ["mcp", "server", "web"]],
  ["packages/test-kit/fixtures/decision-accent-search.ts", ["mcp", "server", "test-kit"]],
] as const)("keeps every test consumer of %s", ([path, consumers]) =>
  withFixtureEffect((fixture) => {
    for (const name of consumers) {
      const dir = name === "test-kit" ? "packages/test-kit" : "apps/" + name
      fixture.write(dir + "/test/probe.test.ts", `import "../../../${path}"`)
    }
    fixture.write(path, "export {}")
    const head = fixture.commit(path)
    const result = select(fixture.root, [fixture.head, head])
    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks.filter((id) => id.endsWith("#test"))).toEqual(
      consumers.map((name) => `@easter-review-desk-mcp/${name}#test`),
    )
  }))
