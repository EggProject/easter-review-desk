import inputs from "../../../../_github/scripts/test-inputs.json" with { type: "json" }
import { ci } from "../../../../_github/scripts/config.ts"
import { realpathSync, symlinkSync, writeFileSync, readFileSync } from "node:fs"
import { join, matchesGlob } from "node:path"
import { beforeAll, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readSelection, verifyTests } from "../../../../_github/scripts/commits/local-ci-plan.ts"
import { config } from "../../src/config.ts"
import { run, scopedFixture, select, selectAsync, withFixtureEffect, workspaceRoot } from "./fixture.ts"

const kit = "packages/test-kit"
const commit = kit + "/ci/commits/check.test.ts"
const helper = kit + "/ci/commits/process-fixture.ts"
const planner = kit + "/ci/affected/check.test.ts"
const workflow = kit + "/ci/browser/workflow.test.ts"
const server = "apps/server/test/unit.test.ts"
const integration = "apps/server/test/mcp/integration/config.test.ts"
const golden = "apps/server/test/media/images/service.test.ts"
const skill = "apps/server/test/mcp/skill/skill.test.ts"
const source = "apps/server/src/item.ts"
const shared = kit + "/src/shared.ts"
const probe = 'import { it, expect } from "vitest"\nit("runs", () => expect(true).toBe(true))\n'
const tasks = (ids: string) => ids.split(" ").filter(Boolean).map(id => "@easter-review-desk/" + id).sort()

const consumers = ["check", "local-ci-release", "local-ci-status", "local-ci-workflow", "local-ci",
  "merge-lock", "merge-pr", "merge-release", "merge-validation", "merge-version", "version-pr"]
  .map(name => kit + "/ci/commits/" + name + ".test.ts")
const cases: [string, string[], string][] = [
  ["six", consumers, "test-kit#lint test-kit#test test-kit#typecheck"],
  [commit, [commit], "test-kit#lint test-kit#test test-kit#typecheck"],
  [helper, [commit], "test-kit#lint test-kit#test test-kit#typecheck"],
  [source, [server], "contract#build mark-engine#build server#build server#lint server#test server#typecheck web#build"],
  ["apps/server/src/index.ts", [integration, server], "contract#build mark-engine#build server#build server#lint server#test server#typecheck web#build"],
  ["apps/server/test/media/images/interior-crop.json", [golden], "contract#build mark-engine#build server#build server#lint server#test server#typecheck web#build"],
  ["docs/artifact/site-src/pages/skill.html", [skill], "contract#build mark-engine#build server#build server#test web#build"],
  ["_github/workflows/ci.yml", [commit, workflow], "test-kit#test"],
  [shared, [server, integration], "contract#build mark-engine#build server#build server#test test-kit#lint test-kit#typecheck web#build"],
  ["apps/server/vitest.config.ts", [skill, integration, server, golden], "contract#build mark-engine#build server#build server#lint server#test server#typecheck web#build"],
  ["apps/server/src/unused.ts", [], "server#build server#lint server#typecheck"],
  ["add", ["apps/server/test/new.test.ts"], "contract#build mark-engine#build server#build server#lint server#test server#typecheck web#build"],
  ["remove", [], "server#build server#lint server#typecheck"],
  ["rename", ["apps/server/test/renamed.test.ts"], "contract#build mark-engine#build server#build server#lint server#test server#typecheck web#build"],
  ["mixed", [commit, planner], "test-kit#lint test-kit#test test-kit#typecheck"],
]

for (const [path, expected, ids] of cases) describe(`affected files for ${path}`, () => {
  const initial = path === "six" ? [ci.checks.lint] : []
  let root: string
  let base: string
  let head: string

  beforeAll(() => Effect.gen(function* () {
    const fixture = yield* scopedFixture
    root = fixture.root
    fixture.write("_github/scripts/config.json", JSON.stringify({
      ...ci, planner: { ...ci.planner, noTestInputs: [...ci.planner.noTestInputs, "apps/server/src/unused.ts"] },
    }))
    fixture.write(helper, "export {}")
    fixture.write(shared, "export {}")
    fixture.write(source, "export {}")
    fixture.write(server, 'import "../src/item.ts"\nimport "../src/index.ts"\nimport "../../../packages/test-kit/src/shared.ts"\n' + probe)
    fixture.write(integration, 'import "../../../src/index.ts"\nimport "../../../../../packages/test-kit/src/shared.ts"\n' + probe)
    fixture.write(commit, 'import "./process-fixture.ts"\n' + probe)
    for (const file of [golden, skill, workflow, planner]) fixture.write(file, probe)
    if (path === "six") {
      for (const file of consumers) fixture.write(file, 'import "./process-fixture.ts"\n' + probe)
      fixture.write(kit + "/ci/commits/local-ci-plan.test.ts", probe)
      fixture.write(commit, 'import "./process-fixture.ts"\nimport "../../../../_github/scripts/commits/local-ci-workflow.ts"\n' + probe)
      fixture.write("_github/merge.md", "workflow")
      fixture.write("_github/scripts/commits/local-ci-workflow.ts", "export {}")
    }
    base = fixture.commit("fixture tests")
    switch (path) {
      case "six":
        for (const file of ["_github/merge.md", "_github/scripts/commits/local-ci-workflow.ts", helper,
          ...["local-ci-workflow", "local-ci", "merge-pr"].map(name => kit + "/ci/commits/" + name + ".test.ts")]) {
          fixture.append(file, "\n")
        }
        break
      case "mixed":
        fixture.append(commit, "\n")
        fixture.append(planner, "\n")
        break
      case "add":
        fixture.write("apps/server/src/new.ts", "export {}")
        fixture.write("apps/server/test/new.test.ts", 'import "../src/new.ts"\n' + probe)
        break
      case "remove":
        fixture.git("rm", source, server)
        break
      case "rename":
        fixture.git("mv", source, "apps/server/src/renamed.ts")
        fixture.git("mv", server, "apps/server/test/renamed.test.ts")
        fixture.write("apps/server/test/renamed.test.ts", 'import "../src/renamed.ts"\n' + probe)
        break
      default:
        if ([source, shared, commit, helper, "apps/server/src/index.ts", "_github/workflows/ci.yml"].includes(path)) fixture.append(path, "\n")
        else fixture.write(path, path.endsWith(".ts") ? "export default {}" : "{}")
    }
    head = fixture.commit(path)
  }))

  it.effect("selects the same owners and tasks in independent processes", () => Effect.promise(async () => {
    const [first, second] = await Promise.all([selectAsync(root, base, head), selectAsync(root, base, head)])
    expect(first.status, first.stderr).toBe(0)
    expect(second.status, second.stderr).toBe(0)
    expect(second.stdout).toBe(first.stdout)
    const plan = readSelection(first.stdout, initial, base, head)
    expect(plan.files.map(item => item.file).sort()).toEqual(expected.toSorted())
    expect(plan.checks).toEqual(path === "mixed" ? [ci.checks.affected] : initial)
    expect(plan.tasks.toSorted()).toEqual(tasks(ids))
  }))

  it.effect("executes exactly the selected files in Vitest", () => Effect.promise(async () => {
    const result = await selectAsync(root, base, head)
    expect(result.status, result.stderr).toBe(0)
    const plan = readSelection(result.stdout, initial, base, head)
    expect(plan.files.map(file => file.file).sort()).toEqual(expected.toSorted())
    if (!expected.length) return
    symlinkSync(join(workspaceRoot, kit, "node_modules"), join(root, "node_modules"))
    writeFileSync(join(root, "vitest.config.mjs"), "export default " + JSON.stringify({
      test: {
        include: plan.files.map(item => item.file), reporters: ["json"], outputFile: "results.json",
        // Each generated file gets its own VM context while the worker is reused.
        pool: "vmThreads", maxWorkers: config.vitestWorkers,
      },
    }))
    const executed = run("node", ["node_modules/vitest/vitest.mjs", "run"], root)
    expect(executed.status, executed.stderr).toBe(0)
    const report: unknown = JSON.parse(readFileSync(join(root, "results.json"), "utf8"))
    expect(verifyTests(report, realpathSync(root), expected).sort()).toEqual(expected.toSorted())
  }))
})

describe("remote-only Turbo comparison", () => {
  let root: string
  let base: string
  let resolved: Awaited<ReturnType<typeof selectAsync>>
  let head: string

  beforeAll(() => Effect.gen(function* () {
    const fixture = yield* scopedFixture
    root = fixture.root
    base = fixture.head
    fixture.git("update-ref", "refs/remotes/origin/main", base)
    fixture.append(ci.planner.graph, "\n")
    head = fixture.commit("format graph")
    resolved = yield* Effect.promise(() => selectAsync(root, base, head))
  }))

  it.effect.each(["origin/main", "refs/remotes/origin/main"])("matches the commit selection for %s", ref =>
    Effect.promise(async () => {
      const remote = await selectAsync(root, ref, head)
      expect(remote.status, remote.stderr).toBe(0)
      expect(resolved.status, resolved.stderr).toBe(0)
      expect(remote.stdout.replace(ref, base)).toBe(resolved.stdout)
      expect(remote.tasks).toEqual(resolved.tasks)
    }))
})

it.effect("rejects omitted, unplanned and duplicate executions", () => Effect.sync(() => {
  const report = (...paths: string[]) => ({ success: true, testResults: paths.map(name => ({
    name: "/repo/" + name, status: "passed", assertionResults: [{ status: "passed" }],
  })) })
  expect(() => verifyTests(report(server), "/repo", [])).toThrow("Missing")
  expect(() => verifyTests(report(server), "/repo", [integration])).toThrow("differs")
  expect(() => verifyTests(report(server), "/old", [server])).toThrow("Invalid")
  for (const assertionResults of [[], [{ status: "failed" }], [{ status: "skipped" }]]) {
    const bad = report(server)
    Object.assign(bad.testResults[0] ?? {}, { assertionResults })
    expect(() => verifyTests(bad, "/repo", [server])).toThrow("Invalid")
  }
  expect(() => verifyTests(report(server), "/repo", [server, integration])).toThrow("differs")
  expect(() => verifyTests(report(server, integration), "/repo", [server])).toThrow("differs")
  expect(() => verifyTests(report(server, server), "/repo", [server])).toThrow("differs")
}))

it.effect("links runtime inputs matched by single-character and class globs", () => withFixtureEffect(fixture => {
  fixture.write(server, probe)
  fixture.write(integration, probe)
  fixture.write("_github/scripts/test-inputs.json", JSON.stringify({
    [server]: ["apps/server/src/ite?.ts"],
    [integration]: ["apps/server/src/ite[cm].ts"],
  }))
  fixture.write(source, "export {}")
  const base = fixture.commit("runtime consumers")
  fixture.append(source, "\n")
  const head = fixture.commit("change runtime input")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  const files = readSelection(result.stdout, [], base, head).files
  expect(files.map(item => item.file).sort()).toEqual([integration, server])
  for (const item of files) expect(item.reasons).toEqual([source])
}))

it.effect("keeps local edges when a deleted workspace loses its installed dependencies", () => withFixtureEffect(fixture => {
  const manifest = readFileSync(join(fixture.root, "package.json"), "utf8")
  fixture.write("package.json", manifest.replace('"workspaces": [', '"workspaces": ["apps/removed",'))
  fixture.write("apps/removed/package.json", JSON.stringify({
    name: "@easter-review-desk/removed", dependencies: { "removed-only": "1.0.0" },
  }))
  const input = "apps/removed/src/input.ts"
  fixture.write(input, 'import "removed-only"')
  fixture.write(server, 'import "../../removed/src/input.ts"\n' + probe)
  const base = fixture.commit("add workspace")
  fixture.git("rm", "-r", "apps/removed")
  fixture.write("package.json", manifest)
  fixture.write(server, probe)
  const head = fixture.commit("delete workspace")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  const files = readSelection(result.stdout, [ci.checks.quality], base, head).files
  expect(files.find(item => item.file === server)?.reasons).toContain(input)
}))

it.effect("rejects an unresolved import", () => withFixtureEffect(fixture => {
  fixture.write(server, 'import "../missing.ts"')
  const result = select(fixture.root, [fixture.head, fixture.commit("missing")])
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("Unresolved dependency ../missing.ts")
}))

it.effect("uses the same workspace graph through a symlinked temporary root", () => withFixtureEffect(fixture => {
  const pkg = "packages/contract"
  const input = pkg + "/src/config.ts"
  fixture.write(pkg + "/package.json", JSON.stringify({
    name: "@easter-review-desk/contract", exports: { "./config": "./src/config.ts" },
    scripts: { build: "echo build", test: "echo test" },
  }))
  fixture.write(input, "export {}")
  fixture.write(server, 'import "@easter-review-desk/contract/config"')
  const base = fixture.commit("workspace export")
  fixture.append(input, "\n")
  const head = fixture.commit("workspace edit")
  const physical = realpathSync(join(fixture.root, ".git"))
  const link = join(physical, "alias")
  symlinkSync(physical, link)
  const direct = select(fixture.root, [ci.planner.selectionFlag, base, head], physical)
  expect(direct.status, direct.stderr).toBe(0)
  expect(readSelection(direct.stdout, [], base, head).files).toEqual([
    { file: server, owner: "@easter-review-desk/server#test", reasons: [input] },
  ])
  const linked = select(fixture.root, [ci.planner.selectionFlag, base, head], link)
  expect(linked.status, linked.stderr).toBe(0)
  expect(linked.stdout).toBe(direct.stdout)
}))

it.effect("rejects unclassified paths before skipping installation", () => withFixtureEffect(fixture => {
  fixture.write("docs/unknown.html", "input")
  const head = fixture.commit("unknown")
  for (const args of [[], ["--plan"]]) {
    const result = select(fixture.root, [...args, fixture.head, head])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("Unclassified test input docs/unknown.html")
  }
}))

it.effect("rejects an exemption even when a document is only read at runtime", () => withFixtureEffect(fixture => {
  const page = "docs/artifact/site-src/pages/skill.html"
  fixture.write(skill, probe)
  fixture.write("_github/scripts/config.json", JSON.stringify({
    ...ci, planner: { ...ci.planner, noTestInputs: [...ci.planner.noTestInputs, page] },
  }))
  const base = fixture.commit("consumer")
  fixture.write(page, "changed")
  const result = select(fixture.root, [base, fixture.commit("page")])
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("Consumed test input cannot be exempt: " + page)
}))

it.effect("matches the recorded runtime dependencies of document and sample readers", () => Effect.sync(() => {
  const ledger = {
    [skill]: ["apps/server/src/mcp/skill/register.ts", "docs/artifact/site-src/pages/skill.html"],
    "packages/contract/test/http/reviews/media.test.ts": ["packages/contract/test/http/reviews/samples.json"],
    "packages/contract/test/http/reviews/reviews.test.ts": ["packages/contract/test/http/reviews/samples.json"],
    [helper]: ["_github/workflows/ci.yml", kit + "/package.json", "commitlint.config.mjs", "_github/scripts/config.json"],
  }
  for (const [file, expected] of Object.entries(ledger)) {
    const actual = Object.entries(inputs).flatMap(([consumer, paths]) => matchesGlob(file, consumer) ? paths : [])
    expect(actual.sort(), file).toEqual(expected.toSorted())
  }
}))

it.effect("changes discovery through tracked settings and rejects stale directories", () => withFixtureEffect(fixture => {
  const file = "apps/extension/test/extra/new.test.ts"
  const settings = "_github/scripts/config.json"
  const discovery = { ...ci.planner.discovery, extension: [...ci.planner.discovery.extension, "test/extra"] }
  fixture.write(settings, JSON.stringify({ ...ci, planner: { ...ci.planner, discovery } }))
  const base = fixture.commit("include additional extension tests")
  fixture.write(file, probe)
  const head = fixture.commit("new test")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [], base, head).files).toEqual([
    { file, owner: "@easter-review-desk/extension#test", reasons: [file] },
  ])
  fixture.write("_github/scripts/test-inputs.json", "{}")
  const missing = select(fixture.root, [head, fixture.commit("stale manual entry")])
  expect(missing.status).toBe(2)
  expect(missing.stderr).toContain("Stale opt-in test")
  for (const manual of discovery.optIn) fixture.write(manual, probe)
  const stale = select(fixture.root, [head, fixture.commit("stale folders")])
  expect(stale.status).toBe(2)
  expect(stale.stderr).toContain("Stale test directory")
}))

it.effect.each(["origin-server.ts", "report.ts", "probe.html", "probe.js"])(
  "selects the installation harness for a change to %s", name => withFixtureEffect(fixture => {
    const harness = kit + "/test/extension-install/harness.test.ts"
    const directory = kit + "/browser/extension-install/"
    fixture.write(harness, probe)
    fixture.write(server, probe)
    fixture.write(directory + "serve.ts", 'import "./origin-server.ts"')
    fixture.write(directory + "origin-server.ts", 'import "./report.ts"')
    fixture.write(directory + "report.ts", "export {}")
    fixture.write(directory + "probe.html", "<html></html>")
    fixture.write(directory + "probe.js", "export {}")
    fixture.write("_github/scripts/test-inputs.json", JSON.stringify(
      Object.fromEntries(Object.entries(inputs).filter(([key]) => key === harness || key.startsWith(directory))),
    ))
    const base = fixture.commit("installation harness")
    fixture.append(directory + name, "\n")
    const head = fixture.commit("change installation input")
    const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
    expect(result.status, result.stderr).toBe(0)
    const files = readSelection(result.stdout, [], base, head).files
    expect(files.map(item => item.file)).toEqual([harness])
    expect(files[0]?.reasons).toEqual([directory + name])
  }))

it.effect("routes a planner-only edit through the package task on the trusted controller", () =>
  withFixtureEffect(fixture => {
    fixture.write(planner, probe)
    const head = fixture.commit("planner only")
    const legacy = select(fixture.root, [fixture.head, head])
    expect(legacy.status, legacy.stderr).toBe(0)
    expect(legacy.tasks.filter(id => id.endsWith("#test"))).toEqual(tasks("test-kit#test"))
    const current = select(fixture.root, [ci.planner.selectionFlag, fixture.head, head])
    expect(current.status, current.stderr).toBe(0)
    const plan = readSelection(current.stdout, [], fixture.head, head)
    expect(plan.files.map(item => item.file)).toEqual([planner])
    expect(plan.checks).toEqual([ci.checks.affected])
    expect(plan.tasks.filter(id => id.endsWith("#test"))).toEqual([])
  }))

it.effect("reads an older revision whose workspaces used another scope", () => withFixtureEffect(fixture => {
  const path = "apps/server/package.json"
  const current = readFileSync(join(fixture.root, path), "utf8")
  const former = current.replace('"@easter-review-desk/server"', '"@former-scope/server"')
  expect(former).not.toBe(current)
  const consumer = "apps/server/test/mcp/scope.test.ts"
  const imports = (scope: string) => `import "${scope}/server/src/index.ts"\n` + probe
  fixture.write(path, former)
  fixture.write(consumer, imports("@former-scope"))
  const base = fixture.commit("former scope")
  fixture.write(path, current)
  fixture.write(consumer, imports("@easter-review-desk"))
  const head = fixture.commit("current scope")
  const renamed = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(renamed.status, renamed.stderr).toBe(0)
  fixture.write(path, former)
  const invalid = select(fixture.root, [ci.planner.selectionFlag, head, fixture.commit("former scope again")])
  expect(invalid.status).not.toBe(0)
  expect(invalid.stderr).toContain("Invalid workspace @former-scope/server")
}))
