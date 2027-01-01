import { controlPackages } from "../src/client-fixture.ts"
import { checks, planner } from "../../../.github/scripts/config.ts"
import { beforeAll, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readSelection } from "../../../.github/scripts/commits/local-ci-plan.ts"
import { scopedFixture, select, selectAsync, withFixtureEffect } from "../src/fixture.ts"

it.effect.each(["ci", "integration", "test"])("keeps test-kit %s changes out of downstream tests", (folder) =>
  withFixtureEffect((fixture) => {
    fixture.write(`packages/test-kit/${folder}/example.test.ts`, "export {}")
    const head = fixture.commit(folder)
    const result = select(fixture.root, [fixture.head, head])
    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks.filter((id) => id.endsWith("#test"))).toEqual(["@easter-review-desk/test-kit#test"])
    expect(result.tasks).not.toContain("@easter-review-desk/test-kit#build")
  }))

const testOwners = {
  "packages/theme-registry": "theme-registry",
  "packages/theme-styles": "theme-styles",
  "packages/theme-boot": "theme-boot",
  "packages/theme-preferences": "theme-preferences",
  ...Object.fromEntries(controlPackages.map(name => ["packages/" + name, name])),
  "packages/deployment-settings": "deployment-settings",
  "packages/image-build": "image-build",
  "packages/upgrade-checks": "upgrade-checks",
  "packages/contract": "contract",
  "packages/mark-engine": "mark-engine",
  "packages/mark-anchor": "mark-anchor",
  "packages/mark-drawing": "mark-drawing",
  "packages/mark-target": "mark-target",
  "apps/web": "web",
  "apps/extension": "extension",
  "apps/server": "server",
  "packages/event-delivery": "event-delivery",
  "packages/identity": "identity",
  "packages/review-operations": "review-operations",
  "packages/storage": "storage",
  "packages/submission-access": "submission-access",
}

for (const [folder, name] of Object.entries(testOwners)) describe(`test edits in ${folder}`, () => {
  const file = folder + "/test/capture/example.test.ts"
  const owner = "@easter-review-desk/" + name + "#test"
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
    expect(result.checks).toEqual([checks.quality])
  }))

  it.effect("attributes the file to its own edit", () => Effect.promise(async () => {
    const result = await selectAsync(root, base, head)
    expect(result.status, result.stderr).toBe(0)
    expect(readSelection(result.stdout, [checks.quality], base, head).files).toEqual([{ file, owner, reasons: [file] }])
  }))
})

it.effect("limits workflow and commit changes to the test kit, its frame prerequisite and CI checks", () =>
  withFixtureEffect((fixture) => {
    fixture.write(".github/merge.md", "Reviewed workflow")
    fixture.write(".github/scripts/commits/local-ci-workflow.ts", "export {}")
    for (const file of ["local-ci-workflow.test", "local-ci.test", "merge-pr.test", "process-fixture"]) {
      fixture.write(`packages/test-kit/ci/commits/${file}.ts`, "export {}")
    }
    fixture.write("packages/test-kit/ci/commits/local-ci.test.ts",
      'import "./process-fixture.ts"\nimport "../../../../.github/scripts/commits/local-ci-workflow.ts"')
    const head = fixture.commit("workflow and commit fixtures")
    const result = select(fixture.root, [planner.selectionFlag, fixture.head, head])
    expect(result.status, result.stderr).toBe(0)
    expect(result.tasks).toEqual([
      "@easter-review-desk/hyper-transport#build",
      ...["lint", "test", "typecheck"].map((task) => `@easter-review-desk/test-kit#${task}`),
    ])
    expect(result.checks).toEqual([checks.lint, checks.quality])
  }))

it.effect.each([
  ["packages/browser-harness/src/effect/temp-folder.ts", ["server", "test-kit"]],
  ["apps/web/src/components/example.tsx", ["server", "web"]],
  ["packages/test-fixtures/src/decision-accent-search.ts", ["server", "test-kit"]],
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
      consumers.map((name) => `@easter-review-desk/${name}#test`),
    )
  }))
