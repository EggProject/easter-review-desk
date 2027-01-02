import { compareCoverage } from "../src/coverage.ts"
import { turboConfig } from "../../../.github/scripts/affected/turbo-inputs.ts"
import inputs from "../../../.github/scripts/test-inputs.json" with { type: "json" }
import { ci, decodeDiscovery } from "../../../.github/scripts/config.ts"
import { mkdirSync, realpathSync, symlinkSync, writeFileSync, readFileSync } from "node:fs"
import { join, matchesGlob } from "node:path"
import { beforeAll, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readSelection, verifyTests } from "../../../.github/scripts/commits/local-ci-plan.ts"
import { config } from "@easter-review-desk/browser-harness/config"
import { run, scopedFixture, select, selectAsync, withFixtureEffect, workspaceRoot } from "../src/fixture.ts"

const kit = "packages/test-kit"
const commit = kit + "/ci/commits/check.test.ts"
const helper = kit + "/ci/commits/process-fixture.ts"
const planner = "packages/planner-tests/test/check.test.ts"
const workflow = kit + "/ci/browser/workflow.test.ts"
const server = "apps/server/test/unit.test.ts"
const integration = "apps/server/test/mcp/integration/config.test.ts"
const golden = "apps/server/test/media/images/service.test.ts"
const skill = "apps/server/test/mcp/skill/skill.test.ts"
const source = "apps/server/src/item.ts"
const catalogue = "packages/translation-catalogues/src/locales/hu/common.json"
const catalogueTest = "packages/i18n/test/catalogue.test.ts"
const shared = kit + "/src/shared.ts"
const literals = "packages/theme/test/literals.test.ts"
const probe = 'import { it, expect } from "vitest"\nit("runs", () => expect(true).toBe(true))\n'
const tasks = (ids: string) => ids.split(" ").filter(Boolean).map(id => "@easter-review-desk/" + id).sort()

const consumers = ["check", "local-ci-status", "local-ci-workflow", "local-ci",
  "merge-confirmation", "merge-lock", "merge-pr", "merge-validation"]
  .map(name => kit + "/ci/commits/" + name + ".test.ts")
const controlBuilds = "test-fixtures#build ui-button#build ui-dialog#build"
const themeBuilds = "theme-registry#build theme-styles#build theme-boot#build theme-preferences#build"
const themeReaders = "theme#build theme#lint theme#typecheck theme-boot#lint theme-boot#typecheck theme-preferences#lint theme-preferences#typecheck"
const translationBuilds = "catalogue-checks#build translation-catalogues#build translations#build"
const webCaptureBuilds = "extension-sign-in#build mark-anchor#build mark-target#build page-capture#build"
const extensionPackageTasks = ["chrome-integration", "extension-sign-in", "page-capture", "tab-drafts"]
  .flatMap(name => [name + "#build", name + "#lint", name + "#typecheck"]).join(" ")
// The extension fixture imports five packages. Only the options form reads translations.
const extensionControlBuilds = [
  "extension-mark-card", "extension-options", "extension-panel", "extension-submit-feedback",
  "extension-target-select", "ui-alert", "ui-card", "ui-empty", "ui-field", "ui-input", "ui-kbd",
  "ui-label", "ui-review-desk-logo", "ui-scroll-area", "ui-select", "ui-separator", "ui-spinner", "ui-textarea",
].map(name => name + "#build").join(" ")
const extensionControlTasks = extensionControlBuilds + " extension-options#lint extension-options#typecheck"
// The mark controls pull in the translated mark view and its labels.
const markControlBuilds = [
  "ui-badge", "ui-item", "ui-mark-color-picker", "ui-mark-shape-picker",
  "ui-picture-mark-form", "ui-toggle-group", "ui-tooltip",
  "ui-avatar", "ui-radio-group", "ui-review-draft", "ui-tabs",
].map(name => name + "#build").join(" ")
const markControlTasks = [
  "ui-mark-editor", "ui-picture-mark-list", "ui-picture-mark-overlay",
  "ui-review-decision", "ui-review-details", "ui-review-side-panel",
]
  .flatMap(name => [name + "#build", name + "#lint", name + "#typecheck"]).join(" ")
const imageControlBuilds = [
  "ui-alert-dialog", "ui-batch-parts", "ui-batch-result",
  "ui-compare-slider", "ui-decided-frames", "ui-frame-comment",
  "ui-image-toolbar", "ui-mobile-image-toolbar", "ui-ok-question",
  "ui-pixel-width", "ui-progress", "ui-resizable",
  "ui-review-frame", "ui-sheet", "ui-slider",
  "ui-switch", "ui-toggle",
].map(name => name + "#build").join(" ")
const imageControlTasks = [
  "screen-batch", "screen-review-image", "ui-batch-detail",
  "ui-frame-picture", "ui-image-views", "ui-image-warnings",
].flatMap(name => [name + "#build", name + "#lint", name + "#typecheck"]).join(" ")
const deskControlBuilds = [
  "ui-archived-thumbnail", "ui-assign-dialog", "ui-decisions-toolbar",
  "ui-dropdown-menu", "ui-inbox-toolbar", "ui-input-group",
  "ui-table", "ui-toast",
].map(name => name + "#build").join(" ")
const deskControlTasks = [
  "screen-decisions", "screen-inbox", "screen-submissions",
  "ui-decision-sheet", "ui-decisions-table", "ui-inbox-badges",
  "ui-inbox-list", "ui-inbox-preview", "ui-submission-card",
].flatMap(name => [name + "#build", name + "#lint", name + "#typecheck"]).join(" ")
const cases: [string, string[], string][] = [
  ["six", consumers, "hyper-transport#build test-kit#lint test-kit#test test-kit#typecheck"],
  [commit, [commit], "hyper-transport#build test-kit#lint test-kit#test test-kit#typecheck"],
  [helper, [commit], "hyper-transport#build test-kit#lint test-kit#test test-kit#typecheck"],
  [catalogue, [catalogueTest], `${themeReaders} ${markControlBuilds} ${imageControlBuilds} ${imageControlTasks} ${deskControlBuilds} ${deskControlTasks} ${markControlTasks} test-fixtures#lint test-fixtures#typecheck browser-harness#build browser-inputs#build ${translationBuilds} ${extensionPackageTasks} ${extensionControlTasks} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build deploy#build extension#build extension#lint extension#typecheck i18n#build desk-navigation#lint desk-navigation#typecheck review-state#lint review-state#typecheck i18n#lint i18n#test i18n#typecheck mark-anchor#build mark-drawing#build mark-target#build hyper-transport#build test-kit#lint test-kit#typecheck ${controlBuilds} ui-decision-text#build ui-decision-text#lint ui-decision-text#typecheck ${themeBuilds} translation-catalogues#lint translation-catalogues#typecheck translations#lint translations#typecheck web#build web#lint web#typecheck`],
  [source, [server], `browser-inputs#build ${translationBuilds} ${webCaptureBuilds} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build deploy#build i18n#build mark-drawing#build hyper-transport#build server#build server#lint server#test server#typecheck test-kit#lint test-kit#typecheck ${controlBuilds} ${themeBuilds} web#build`],
  ["apps/server/src/index.ts", [integration, server], `browser-inputs#build ${translationBuilds} ${webCaptureBuilds} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build deploy#build i18n#build mark-drawing#build hyper-transport#build server#build server#lint server#test server#typecheck test-kit#lint test-kit#typecheck ${controlBuilds} ${themeBuilds} web#build`],
  ["packages/test-fixtures/src/server/media/images/interior-crop.json", [golden], `browser-inputs#build ${translationBuilds} ${webCaptureBuilds} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build i18n#build mark-drawing#build hyper-transport#build server#build server#lint server#test server#typecheck test-fixtures#lint test-fixtures#typecheck test-kit#lint test-kit#typecheck ${controlBuilds} ${themeBuilds} web#build`],
  ["apps/server/test/mcp/skill/expected.md", [skill], `browser-inputs#build ${translationBuilds} ${webCaptureBuilds} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build i18n#build mark-drawing#build hyper-transport#build server#build server#lint server#test server#typecheck test-kit#lint test-kit#typecheck ${controlBuilds} ${themeBuilds} web#build`],
  [".github/workflows/ci.yml", [commit, workflow], "test-kit#test"],
  [shared, [server, integration], `browser-inputs#build ${translationBuilds} ${webCaptureBuilds} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build i18n#build mark-drawing#build hyper-transport#build server#build server#test test-kit#lint test-kit#typecheck ${controlBuilds} ${themeBuilds} web#build`],
  ["apps/server/vitest.config.ts", [skill, integration, server, golden], `browser-inputs#build ${translationBuilds} ${webCaptureBuilds} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build i18n#build mark-drawing#build hyper-transport#build server#build server#lint server#test server#typecheck ${controlBuilds} ${themeBuilds} web#build`],
  // The decision-label scan reads every .ts file under the server source tree.
  ["apps/server/src/unused.mts", [], "deploy#build hyper-transport#build server#build server#lint server#typecheck test-kit#lint test-kit#typecheck"],
  ["add", ["apps/server/test/new.test.ts"], `browser-inputs#build ${translationBuilds} ${webCaptureBuilds} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build deploy#build i18n#build mark-drawing#build hyper-transport#build server#build server#lint server#test server#typecheck test-kit#lint test-kit#typecheck ${controlBuilds} ${themeBuilds} web#build`],
  ["remove", [server], `browser-inputs#build ${translationBuilds} ${webCaptureBuilds} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build deploy#build i18n#build mark-drawing#build hyper-transport#build server#build server#lint server#test server#typecheck test-kit#lint test-kit#typecheck ${controlBuilds} ${themeBuilds} web#build`],
  ["rename", ["apps/server/test/renamed.test.ts"], `browser-inputs#build ${translationBuilds} ${webCaptureBuilds} desk-navigation#build domain-schemas#build extension-messages#build frame-messages#build http-contract#build review-state#build deploy#build i18n#build mark-drawing#build hyper-transport#build server#build server#lint server#test server#typecheck test-kit#lint test-kit#typecheck ${controlBuilds} ${themeBuilds} web#build`],
  ["mixed", [commit, planner], "planner-tests#lint planner-tests#typecheck hyper-transport#build test-kit#lint test-kit#test test-kit#typecheck"],
]

for (const [path, expected, ids] of cases) describe(`affected files for ${path}`, () => {
  const initial = path === "six" ? [ci.checks.lint, ci.checks.quality] : path === ".github/workflows/ci.yml" ? [] : [ci.checks.quality]
  let root: string
  let base: string
  let head: string

  beforeAll(() => Effect.gen(function* () {
    const fixture = yield* scopedFixture
    root = fixture.root
    fixture.write(".github/scripts/config.json", JSON.stringify({
      ...ci, planner: { ...ci.planner, noTestInputs: [...ci.planner.noTestInputs, "apps/server/src/unused.mts"] },
    }))
    fixture.write(helper, "export {}")
    fixture.write(shared, "export {}")
    fixture.write(source, "export {}")
    fixture.write(server, `import "../src/item.ts"\nimport "../src/index.ts"\nimport "../../../${shared}"\n` + probe)
    fixture.write(integration, `import "../../../src/index.ts"\nimport "../../../../../${shared}"\n` + probe)
    fixture.write(commit, 'import "./process-fixture.ts"\n' + probe)
    for (const file of [golden, skill, workflow, planner]) fixture.write(file, probe)
    if (path === catalogue) {
      fixture.write(catalogue, '{"title":"before"}')
      const manifest = "packages/translation-catalogues/package.json"
      fixture.write(manifest, readFileSync(join(workspaceRoot, manifest), "utf8"))
      fixture.write("packages/i18n/src/index.ts",
        'export { default as messages } from "@easter-review-desk/translation-catalogues/locales/hu/common.json"')
      fixture.write(catalogueTest, `import { messages } from "../src/index.ts"
import { it, expect } from "vitest"
it("reads the updated catalogue", () => expect(messages.title).toBe("after"))
`)
    }
    if (path === "six") {
      for (const file of consumers) fixture.write(file, 'import "./process-fixture.ts"\n' + probe)
      fixture.write(kit + "/ci/commits/local-ci-plan.test.ts", probe)
      fixture.write(commit, 'import "./process-fixture.ts"\nimport "../../../../.github/scripts/commits/local-ci-workflow.ts"\n' + probe)
      fixture.write(".github/merge.md", "workflow")
      fixture.write(".github/scripts/commits/local-ci-workflow.ts", "export {}")
    }
    base = fixture.commit("fixture tests")
    switch (path) {
      case "six":
        for (const file of [".github/merge.md", ".github/scripts/commits/local-ci-workflow.ts", helper,
          ...["local-ci-workflow", "local-ci", "merge-pr"].map(name => kit + "/ci/commits/" + name + ".test.ts")]) {
          fixture.append(file, "\n")
        }
        break
      case catalogue:
        fixture.write(catalogue, '{"title":"after"}')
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
        fixture.git("rm", source)
        fixture.write(server, probe)
        break
      case "rename":
        fixture.git("mv", source, "apps/server/src/renamed.ts")
        fixture.git("mv", server, "apps/server/test/renamed.test.ts")
        fixture.write("apps/server/test/renamed.test.ts",
          `import "../src/renamed.ts"\nimport "../src/index.ts"\nimport "../../../${shared}"\n` + probe)
        break
      default:
        if ([source, shared, commit, helper, "apps/server/src/index.ts", ".github/workflows/ci.yml"].includes(path)) fixture.append(path, "\n")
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
    if (path === "remove") expect(plan.files[0]?.reasons).toContain(source)
    if (path === "rename") expect(plan.files[0]?.reasons).toEqual([
      source, "apps/server/src/renamed.ts", server, "apps/server/test/renamed.test.ts",
    ].sort())
    if (path === catalogue) {
      expect(plan.files).toEqual([{ file: catalogueTest, owner: "@easter-review-desk/i18n#test", reasons: [catalogue] }])
    }
    expect(plan.checks).toEqual(path === "mixed" ? [ci.checks.quality, ci.checks.affected] : initial)
    expect(plan.tasks.toSorted()).toEqual(tasks(ids))
  }))

  it.effect("executes exactly the selected files in Vitest", () => Effect.promise(async () => {
    const result = await selectAsync(root, base, head)
    expect(result.status, result.stderr).toBe(0)
    const plan = readSelection(result.stdout, initial, base, head)
    expect(plan.files.map(file => file.file).sort()).toEqual(expected.toSorted())
    if (!expected.length) return
    if (path === catalogue) {
      // Resolve the changed workspace before the shared Vitest installation.
      const scope = join(root, "packages/i18n/node_modules/@easter-review-desk")
      mkdirSync(scope, { recursive: true })
      symlinkSync(join(root, "packages/translation-catalogues"), join(scope, "translation-catalogues"))
    }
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
    const files = verifyTests(report, realpathSync(root), expected)
    const consumer = (file: string) => {
      const name = file.split("/")[1]
      if (!name) throw new Error("Missing test package for " + file)
      return { file, owner: file === planner ? ci.checks.affected : "@easter-review-desk/" + name + "#test" }
    }
    compareCoverage(expected.map(consumer), plan.files, files.map(consumer))
    expect(files.sort()).toEqual(expected.toSorted())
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

it.effect("carries a historical input through a moved test and rejects loss of its successor", () =>
  withFixtureEffect(fixture => {
    const next = "apps/server/test/successor.test.ts"
    const moved = "apps/server/src/renamed.ts"
    fixture.write(source, "export const value = 1")
    fixture.write(helper, `export { value } from "../../../../${source}"`)
    fixture.write(server, `import "../../../${helper}"\n` + probe)
    const base = fixture.commit("original indirect consumer")
    fixture.git("mv", source, moved)
    fixture.git("mv", server, next)
    fixture.write(helper, `export { value } from "../../../../${moved}"`)
    const head = fixture.commit("move input and consumer")
    const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
    expect(result.status, result.stderr).toBe(0)
    const plan = readSelection(result.stdout, [ci.checks.quality], base, head)
    expect(plan.files).toEqual([{
      owner: "@easter-review-desk/server#test", file: next, reasons: [server, next, source, moved, helper].sort(),
    }])
    fixture.git("rm", next)
    const missing = select(fixture.root, [ci.planner.selectionFlag, base, fixture.commit("lose the test")])
    expect(missing.status).toBe(2)
    expect(missing.stderr).toContain("Missing test successor for " + server)
  }))

it.effect("does not accept an unrelated test in place of a removed consumer", () => withFixtureEffect(fixture => {
  fixture.write(source, "export const item = 1")
  fixture.write(server, 'import "../src/item.ts"\n' + probe)
  const base = fixture.commit("needed behaviour")
  fixture.git("rm", server)
  fixture.append(source, "\n")
  fixture.write(integration, "export {}")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, fixture.commit("unrelated test")])
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("Missing test successor for " + server)
}))

it.effect("follows a reviewed test successor even after a complete rewrite", () => withFixtureEffect(fixture => {
  const successor = "apps/server/test/storage/upgrade.test.ts"
  const previous = "apps/server/test/storage/wal.test.ts"
  expect(ci.planner.testSuccessors).toContainEqual({ previous, current: successor })
  fixture.write(".github/scripts/config.json", JSON.stringify(ci))
  fixture.write(source, "export const version = 1")
  fixture.write(previous, 'import "../../src/item.ts"\n' + probe)
  const base = fixture.commit("journal evidence before migration")
  fixture.git("rm", previous)
  fixture.append(source, "\n")
  fixture.write(successor, 'import { test } from "vitest"\ntest("upgrade", () => {})')
  const head = fixture.commit("replace the journal test with the upgrade check")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([{
    owner: "@easter-review-desk/server#test", file: successor, reasons: [previous, source, successor].sort(),
  }])
  fixture.git("rm", successor)
  const missing = select(fixture.root, [ci.planner.selectionFlag, base, fixture.commit("drop the upgrade check")])
  expect(missing.status).toBe(2)
  expect(missing.stderr).toContain("Missing test successor for " + previous)
}))

it.effect("requires the earlier manifest and lock for the last React import", () => withFixtureEffect(fixture => {
  const name = "apps/server/package.json"
  const original = readFileSync(join(fixture.root, name), "utf8")
  const lock = readFileSync(join(fixture.root, "bun.lock"), "utf8")
  fixture.write(".github/scripts/test-inputs.json", JSON.stringify({ [server]: ["bun.lock"] }))
  const react = "19.3.1"
  fixture.write(name, JSON.stringify({ name: "@easter-review-desk/server", dependencies: { react } }))
  fixture.write(server, 'import "../src/item.ts"')
  fixture.write(source, 'import "react/jsx-runtime"')
  const absent = fixture.commit("missing lock entry")
  fixture.write("bun.lock", JSON.stringify({
    workspaces: { "apps/server": { dependencies: { react } } }, packages: { react: ["react@" + react] },
  }))
  const base = fixture.commit("track React in the historical lock")
  fixture.write(name, original)
  fixture.write("bun.lock", lock)
  fixture.write(source, "export {}")
  const head = fixture.commit("remove the last React use")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files.find(item => item.file === server)?.reasons)
    .toContain(source)
  const rejected = select(fixture.root, [ci.planner.selectionFlag, absent, head])
  expect(rejected.status).toBe(2)
  expect(rejected.stderr).toContain("Missing historical lock entry for react in apps/server")
}))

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

it.effect("selects the extension panel digest test when only its reference image changes", () => withFixtureEffect(fixture => {
  const file = kit + "/test/harness/extension-flows-config.test.ts"
  const image = "packages/test-kit/goldens/extension-flows/bovitmeny-elo-oldal.png"
  fixture.write(file, probe)
  fixture.write(image, "original")
  const base = fixture.commit("reference panel")
  fixture.write(image, "changed")
  const head = fixture.commit("replace reference panel")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  const owner = "@easter-review-desk/test-kit#test"
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([{ file, owner, reasons: [image] }])
  expect(turboConfig(fixture.root).tasks[owner]?.inputs).toContain("$TURBO_ROOT$/" + image)
}))

it.effect("selects the literal scan for changed, added and removed application text", () => withFixtureEffect(fixture => {
  const page = "apps/web/index.html"
  const view = "apps/web/src/App.tsx"
  const options = "apps/extension/src/entrypoints/options/index.html"
  const style = "apps/extension/src/nested/component/style.css"
  fixture.write(literals, probe)
  fixture.write(page, "<html></html>")
  fixture.write(view, 'import "@/client-only"')
  fixture.write(options, "<html></html>")
  const base = fixture.commit("application sources")
  fixture.append(page, "\n")
  fixture.append(view, "\n")
  fixture.git("rm", options)
  fixture.write(style, ".panel {}")
  const head = fixture.commit("change application text")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  const plan = readSelection(result.stdout, [ci.checks.quality], base, head)
  const owner = "@easter-review-desk/theme#test"
  expect(plan.tasks).toContain(owner)
  const reasons = [page, view, options, style].sort()
  expect(plan.files).toEqual([{ file: literals, owner, reasons }])
  const patterns = turboConfig(fixture.root).tasks[owner]?.inputs ?? []
  for (const reason of reasons) {
    expect(patterns.some(pattern => matchesGlob("$TURBO_ROOT$/" + reason, pattern)), reason).toBe(true)
  }
}))

it.effect("selects the translation CLI for source text in both clients without running their imports", () => withFixtureEffect(fixture => {
  const file = "packages/i18n/test/cli.test.ts"
  const view = "apps/web/src/view.tsx"
  const panel = "apps/extension/src/screens/sidepanel/panel.tsx"
  const configuration = "packages/i18n/i18next.config.ts"
  const settings = "packages/i18n/config.json"
  fixture.write(file, probe)
  fixture.write(configuration, 'import "./config.json"')
  fixture.write(settings, "{}")
  fixture.write(view, 'import "@/browser-only"')
  fixture.write(panel, 'import "@/extension-only"')
  const base = fixture.commit("translation inputs")
  fixture.git("rm", view)
  fixture.append(panel, "\n")
  fixture.append(settings, "\n")
  const head = fixture.commit("change both clients and translation settings")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  const plan = readSelection(result.stdout, [ci.checks.quality], base, head)
  const owner = "@easter-review-desk/i18n#test"
  expect(plan.tasks).toContain(owner)
  expect(plan.files).toEqual([{ file, owner, reasons: [view, panel, settings].sort() }])
  const patterns = turboConfig(fixture.root).tasks[owner]?.inputs ?? []
  for (const reason of [view, panel]) {
    expect(patterns.some(pattern => matchesGlob("$TURBO_ROOT$/" + reason, pattern)), reason).toBe(true)
  }
}))

it.effect("follows imports of scanned text only for the test executing it", () => withFixtureEffect(fixture => {
  const view = "apps/web/src/view.ts"
  fixture.write(literals, probe)
  fixture.write(server, 'import "../../web/src/view.ts"')
  fixture.write(view, `import "../../../${shared}"`)
  fixture.write(shared, "export {}")
  const base = fixture.commit("a scanned module also runs")
  fixture.append(shared, "\n")
  const head = fixture.commit("change an import outside the scan")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([
    { file: server, owner: "@easter-review-desk/server#test", reasons: [shared] },
  ])
  fixture.write(view, 'import "@/missing"')
  const invalid = select(fixture.root, [ci.planner.selectionFlag, head, fixture.commit("break the executed module")])
  expect(invalid.status).toBe(2)
  expect(invalid.stderr).toContain("Unresolved dependency @/missing in " + view)
}))

it.effect("selects the public entry checks without executing the modules they locate", () =>
  withFixtureEffect(fixture => {
    const consumer = kit + "/ci/browser/fixture-assets.test.ts"
    const entries = ["browser-harness", "browser-inputs", "planner-tests", "test-fixtures"]
      .map(name => "packages/" + name + "/src/" + name + ".ts")
    const dependency = "packages/test-fixtures/src/sample.ts"
    const test = "packages/test-fixtures/test/sample.test.ts"
    fixture.write(consumer, 'import "../../../browser-inputs/src/browser-inputs.ts"')
    for (const entry of entries) fixture.write(entry, "export {}")
    fixture.write("packages/test-fixtures/src/test-fixtures.ts", 'import "./sample.ts"')
    fixture.write(dependency, "export {}")
    fixture.write(test, 'import "../src/test-fixtures.ts"')
    const base = fixture.commit("resolve the test workspace entries")
    for (const entry of [...entries, dependency]) fixture.append(entry, "\n")
    const head = fixture.commit("change the entries and a private dependency")
    const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
    expect(result.status, result.stderr).toBe(0)
    const files = readSelection(result.stdout, [ci.checks.quality], base, head).files
    expect(files.find(item => item.file === consumer)?.reasons).toEqual(entries)
    expect(files.find(item => item.file === test)?.reasons).toContain(dependency)
  }))

it.effect("selects the registration check when a shared browser source changes", () =>
  withFixtureEffect(fixture => {
    const registration = kit + "/ci/browser/registration.test.ts"
    const install = kit + "/test/extension-install/install-check.test.ts"
    const cli = "packages/browser-harness/src/browser/extension-install/cli/index.ts"
    const sources = [
      "packages/browser-harness/src/browser/extension-loader.ts",
      "packages/test-fixtures/src/browser/review-flows/shared/seed.ts",
    ]
    fixture.write(registration, 'import "../../../browser-inputs/src/inputs.ts"')
    fixture.write("packages/browser-inputs/src/inputs.ts", "export {}")
    fixture.write(install, probe)
    fixture.write(cli, "export {}")
    for (const path of sources) fixture.write(path, "export {}")
    const base = fixture.commit("register the shared browser sources")
    for (const path of [...sources, cli]) fixture.append(path, "\n")
    const head = fixture.commit("change suite and manual installation sources")
    const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
    expect(result.status, result.stderr).toBe(0)
    expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([
      { file: registration, owner: "@easter-review-desk/test-kit#test", reasons: sources },
      { file: install, owner: "@easter-review-desk/test-kit#test", reasons: [cli] },
    ])
  }))

it.effect("keeps the suite inventory independent of imports run by another test", () => withFixtureEffect(fixture => {
  const inventory = "packages/browser-inputs/test/browser-inputs.test.ts"
  const scenario = kit + "/browser/sample/scenario.spec.ts"
  const loaded = kit + "/test/loaded.test.ts"
  fixture.write(inventory, 'import "../src/suites.ts"')
  fixture.write("packages/browser-inputs/src/suites.ts", "export {}")
  fixture.write(loaded, 'import "../browser/sample/scenario.spec.ts"')
  fixture.write(scenario, 'import "../../src/shared.ts"')
  fixture.write(shared, "export {}")
  const base = fixture.commit("discover and execute a browser suite")
  fixture.append(shared, "\n")
  fixture.append(scenario, "\n")
  const head = fixture.commit("change both the listed file and its dependency")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([
    { file: inventory, owner: "@easter-review-desk/browser-inputs#test", reasons: [scenario] },
    { file: loaded, owner: "@easter-review-desk/test-kit#test", reasons: [scenario, shared] },
  ])
}))

it.effect("links runtime inputs matched by single-character and class globs", () => withFixtureEffect(fixture => {
  fixture.write(server, probe)
  fixture.write(integration, probe)
  fixture.write(".github/scripts/test-inputs.json", JSON.stringify({
    [server]: ["apps/server/src/ite?.ts"],
    [integration]: ["apps/server/src/ite[cm].ts"],
  }))
  fixture.write(source, "export {}")
  const base = fixture.commit("runtime consumers")
  fixture.append(source, "\n")
  const head = fixture.commit("change runtime input")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  const files = readSelection(result.stdout, [ci.checks.quality], base, head).files
  expect(files.map(item => item.file).sort()).toEqual([integration, server])
  for (const item of files) expect(item.reasons).toEqual([source])
}))

it.effect.each([
  { retained: false, range: "1.0.0" },
  { retained: true, range: "1.0.0" },
  { retained: true, range: "^1.0.0" },
])("keeps local edges for a deleted workspace with pin $range, retained = $retained", ({ retained, range }) => withFixtureEffect(fixture => {
  if (retained) fixture.write("apps/deploy/package.json", JSON.stringify({
    name: "@easter-review-desk/deploy", dependencies: { "removed-only": "2.0.0" },
  }))
  const manifest = readFileSync(join(fixture.root, "package.json"), "utf8")
  fixture.write("package.json", manifest.replace('"workspaces": [', '"workspaces": ["apps/removed",'))
  fixture.write("apps/removed/package.json", JSON.stringify({
    name: "@easter-review-desk/removed", dependencies: { "removed-only": range },
  }))
  fixture.write("bun.lock", JSON.stringify({
    workspaces: { "apps/removed": { dependencies: { "removed-only": range } } },
    packages: { "removed-only": ["removed-only@1.0.0"] },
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

it.effect("keeps local edges when every workspace drops a dependency", () => withFixtureEffect(fixture => {
  const file = "apps/server/package.json"
  const original = readFileSync(join(fixture.root, file), "utf8")
  fixture.write(file, JSON.stringify({ name: "@easter-review-desk/server", devDependencies: { "removed-tool": "1.0.0" } }))
  fixture.write("bun.lock", JSON.stringify({
    workspaces: { "apps/server": { devDependencies: { "removed-tool": "1.0.0" } } },
    packages: { "removed-tool": ["removed-tool@1.0.0"] },
  }))
  fixture.write(source, 'import "removed-tool/feature"')
  fixture.write(server, 'import "../src/item.ts"\n' + probe)
  const base = fixture.commit("use the dependency")
  fixture.write(file, original)
  fixture.write(source, "export {}")
  const head = fixture.commit("drop the dependency")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files.find(item => item.file === server)?.reasons).toContain(source)
  fixture.write(server, 'import "removed-tool"')
  const invalid = select(fixture.root, [ci.planner.selectionFlag, head, fixture.commit("undeclared head import")])
  expect(invalid.status).toBe(2)
  expect(invalid.stderr).toContain("Unresolved dependency removed-tool")
  fixture.write(server, 'import "undeclared-tool"')
  const undeclared = fixture.commit("import without a declaration")
  fixture.write(server, probe)
  const repaired = select(fixture.root, [ci.planner.selectionFlag, undeclared, fixture.commit("drop the undeclared import")])
  expect(repaired.status).toBe(2)
  expect(repaired.stderr).toContain("Unresolved dependency undeclared-tool")
}))

it.effect("resolves removed dependencies only at a retained identical pin in the historical graph", () => withFixtureEffect(fixture => {
  const file = "apps/server/package.json"
  const original = readFileSync(join(fixture.root, file), "utf8")
  const dependencies = { "@base-ui/react": "1.9.0", cn: "0.5.2" }
  fixture.write("apps/web/package.json", JSON.stringify({ name: "@easter-review-desk/web", dependencies }))
  fixture.write(file, JSON.stringify({ name: "@easter-review-desk/server", devDependencies: dependencies }))
  fixture.write(server, 'import "../src/item.ts"')
  fixture.write(source, 'import "@base-ui/react/button"; import "cn"')
  const base = fixture.commit("consumer before moving UI dependencies")
  fixture.git("rm", source)
  fixture.write(file, original)
  fixture.write(server, probe)
  const head = fixture.commit("remove old consumer")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files.find(item => item.file === server)?.reasons).toContain(source)
  fixture.write(server, 'import "@base-ui/react/button"')
  const invalid = select(fixture.root, [ci.planner.selectionFlag, head, fixture.commit("undeclared head import")])
  expect(invalid.status).toBe(2)
  expect(invalid.stderr).toContain("Unresolved dependency @base-ui/react/button")
}))

it.effect.each([
  { path: "@base-ui/react/missing", version: "1.9.0" },
  { path: "@base-ui/react/button", version: "1.8.0" },
  { path: "@base-ui/react/button", version: "npm:@base-ui/react@1.9.0" },
  { path: "@base-ui/react/button", version: undefined },
  { path: "@/missing", version: "1.9.0" },
  { path: "@easter-review-desk/web/missing", version: "1.9.0" },
  { path: "../missing.ts", version: "1.9.0" },
])("rejects an invalid historical import $path with declaration $version", ({ path, version }) => withFixtureEffect(fixture => {
  const file = "apps/server/package.json"
  const original = readFileSync(join(fixture.root, file), "utf8")
  const manifest = (name: string, pin?: string) => JSON.stringify({
    name: "@easter-review-desk/" + name, dependencies: { "@base-ui/react": pin },
  })
  fixture.write("apps/web/package.json", manifest("web", "1.9.0"))
  fixture.write(file, manifest("server", version))
  fixture.write(server, `import "${path}"`)
  const base = fixture.commit("invalid old import")
  fixture.write(file, original)
  fixture.write(server, probe)
  const result = select(fixture.root, [ci.planner.selectionFlag, base, fixture.commit("remove import")])
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("Unresolved dependency " + path)
}))

it.effect("selects the consumer of the generated frame from both tracked inputs", () =>
  withFixtureEffect(async fixture => {
    const build = "packages/hyper-transport/build-frame.ts"
    const entry = "packages/hyper-transport/src/html/frame-bootstrap.ts"
    const manifest = "packages/hyper-transport/package.json"
    fixture.write(manifest, readFileSync(join(workspaceRoot, manifest), "utf8"))
    fixture.write(server, 'import "@easter-review-desk/hyper-transport/html/frame-document"')
    fixture.write("packages/hyper-transport/src/html/frame-document.ts",
      'import bootstrap from "../../dist/html/frame-bootstrap.json" with { type: "json" }\nexport { bootstrap }')
    fixture.write(build, "export const build = true")
    const missing = fixture.commit("missing frame source")
    fixture.write(entry, "export const frame = true")
    const base = fixture.commit("restore frame source")
    const invalid = await selectAsync(fixture.root, missing, base)
    expect(invalid.status).toBe(2)
    expect(invalid.stderr).toContain("Missing frame bootstrap input")
    for (const file of [build, entry]) fixture.append(file, "\n")
    const head = fixture.commit("update both inputs of the frame")
    const result = await selectAsync(fixture.root, base, head)
    expect(result.status, result.stderr).toBe(0)
    expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([
      { file: server, owner: "@easter-review-desk/server#test", reasons: [build, entry] },
    ])
  }))

it.effect("tracks macro imports without executing them and retains other import forms", () =>
  withFixtureEffect(async fixture => {
    const macro = "apps/server/src/checksum.ts"
    const inputs = ["firstsecond", "module", "selected", "reexport"].map(name => "apps/server/src/" + name + ".ts")
    fixture.write(server, 'import "../src/item.ts"')
    fixture.write(source, [
      'import { checksum } from "./checksum.ts" with { type: "macro" }',
      'import type { Ignored } from "./type-only.ts"',
      'export const value = checksum()',
      'export const resolved = require.resolve("./module")',
      'export const joined = import("./first" + "second")',
      'export const conditional = import(true ? "./selected" : "./unreachable")',
      'export { item } from "./reexport.ts"',
    ].join("\n"))
    fixture.write(macro, 'export function checksum() { throw new Error("Executed a Git tree macro") }')
    for (const file of inputs) fixture.write(file, "export const item = 1")
    const base = fixture.commit("consumer of an executable macro")
    const reasons = [macro, ...inputs].sort()
    for (const file of reasons) fixture.append(file, "\n")
    const head = fixture.commit("change all runtime inputs")
    const result = await selectAsync(fixture.root, base, head)
    expect(result.status, result.stderr).toBe(0)
    expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([
      { file: server, owner: "@easter-review-desk/server#test", reasons },
    ])
    fixture.append(source, '\nimport "./missing.ts"')
    const invalid = await selectAsync(fixture.root, head, fixture.commit("unresolved import beside a macro"))
    expect(invalid.status).toBe(2)
    expect(invalid.stderr).toContain("Unresolved dependency ./missing.ts")
  }))

it.effect("rejects an unresolved import", () => withFixtureEffect(fixture => {
  fixture.write(server, 'import "../missing.ts"')
  const result = select(fixture.root, [fixture.head, fixture.commit("missing")])
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("Unresolved dependency ../missing.ts")
}))

it.effect("resolves a public JSON subpath only from the tracked workspace", () => withFixtureEffect(fixture => {
  const pkg = "packages/domain-schemas"
  const input = pkg + "/settings/limits.json"
  const manifest = (target: string) => JSON.stringify({
    name: "@easter-review-desk/domain-schemas", exports: { "./config.json": target },
    scripts: { build: "echo build", test: "echo test" },
  })
  fixture.write(pkg + "/package.json", manifest("./settings/limits.json"))
  fixture.write(input, '{"limit":1}')
  fixture.write(server, 'import settings from "@easter-review-desk/domain-schemas/config.json" with { type: "json" }')
  const base = fixture.commit("workspace JSON export")
  fixture.write(input, '{"limit":2}')
  const head = fixture.commit("change JSON data")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([
    { file: server, owner: "@easter-review-desk/server#test", reasons: [input] },
  ])

  fixture.write(pkg + "/package.json", manifest("./settings/untracked.json"))
  const broken = fixture.commit("missing exported JSON")
  fixture.write(pkg + "/settings/untracked.json", "{}")
  const missing = select(fixture.root, [ci.planner.selectionFlag, head, broken])
  expect(missing.status).toBe(2)
  expect(missing.stderr).toContain("Unresolved dependency @easter-review-desk/domain-schemas/config.json")
}))

it.effect("traces an exported workspace SVG in the current and previous trees", () => withFixtureEffect(fixture => {
  const pkg = "packages/theme-boot"
  const manifest = pkg + "/package.json"
  const before = pkg + "/src/logo.svg"
  const after = pkg + "/src/mark.svg"
  const expose = (file: string) => JSON.stringify({
    name: "@easter-review-desk/theme-boot", exports: { "./assets/logo.svg": "./src/" + file },
    scripts: { build: "echo build", test: "echo test" },
  })
  fixture.write(manifest, expose("logo.svg"))
  fixture.write(before, "<svg/>")
  fixture.write(server, 'import "@easter-review-desk/theme-boot/assets/logo.svg"')
  const base = fixture.commit("export an SVG")
  fixture.git("rm", before)
  fixture.write(manifest, expose("mark.svg"))
  fixture.write(after, '<svg width="10"/>')
  const head = fixture.commit("replace the exported SVG")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([
    // The owner survives. The deleted logo can only enter its reasons through the earlier tree.
    { file: server, owner: "@easter-review-desk/server#test", reasons: [before, after, manifest].sort() },
  ])
}))

it.effect.each(["unexported", "untracked"])("rejects an %s workspace SVG in either tree", state => withFixtureEffect(fixture => {
  const asset = "packages/theme-boot/src/logo.svg"
  const path = "@easter-review-desk/theme-boot/assets/logo.svg"
  fixture.write("packages/theme-boot/package.json", JSON.stringify({
    name: "@easter-review-desk/theme-boot",
    exports: { [state === "unexported" ? "./private.svg" : "./assets/logo.svg"]: "./src/logo.svg" },
  }))
  if (state === "unexported") fixture.write(asset, "<svg/>")
  fixture.write(server, 'import "' + path + '"')
  const head = fixture.commit("invalid SVG import")
  if (state === "untracked") fixture.write(asset, "<svg/>")
  fixture.write(server, probe)
  const repaired = fixture.commit("remove invalid import")
  for (const [base, next] of [[fixture.head, head], [head, repaired]] as const) {
    const result = select(fixture.root, [ci.planner.selectionFlag, base, next])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain(state === "untracked" ? "Unresolved dependency " + path : "./assets/logo.svg")
  }
}))

it.effect("uses the same workspace graph through a symlinked temporary root", () => withFixtureEffect(fixture => {
  const pkg = "packages/domain-schemas"
  const input = pkg + "/src/config.ts"
  fixture.write(pkg + "/package.json", JSON.stringify({
    name: "@easter-review-desk/domain-schemas", exports: { "./config": "./src/config.ts" },
    scripts: { build: "echo build", test: "echo test" },
  }))
  fixture.write(input, "export {}")
  fixture.write(server, 'import "@easter-review-desk/domain-schemas/config"')
  const base = fixture.commit("workspace export")
  fixture.append(input, "\n")
  const head = fixture.commit("workspace edit")
  const physical = realpathSync(join(fixture.root, ".git"))
  const link = join(physical, "alias")
  symlinkSync(physical, link)
  const direct = select(fixture.root, [ci.planner.selectionFlag, base, head], physical)
  expect(direct.status, direct.stderr).toBe(0)
  expect(readSelection(direct.stdout, [ci.checks.quality], base, head).files).toEqual([
    { file: server, owner: "@easter-review-desk/server#test", reasons: [input] },
  ])
  const linked = select(fixture.root, [ci.planner.selectionFlag, base, head], link)
  expect(linked.status, linked.stderr).toBe(0)
  expect(linked.stdout).toBe(direct.stdout)
}))

it.effect("tracks both CI trees and keeps planner tests separate when workflows move", () => withFixtureEffect(fixture => {
  const retired = "apps/extension/test/retired/example.test.ts"
  const discovery = { ...ci.planner.discovery, extension: ["test/retired"] }
  fixture.git("mv", ".github", "_github")
  fixture.write("_github/merge.md", "guide")
  fixture.write("_github/workflows/release.yml", "name: release")
  fixture.write("_github/scripts/config.json", JSON.stringify({ planner: { discovery } }))
  fixture.write("_github/scripts/test-inputs.json", JSON.stringify({
    [planner]: ["_github/workflows/ci.yml"], [workflow]: ["_github/scripts/reader.ts"],
  }))
  fixture.write("_github/scripts/reader.ts", 'import "./dependency.ts"')
  fixture.write("_github/scripts/dependency.ts", "export {}")
  for (const file of [retired, planner, workflow, commit, ...discovery.optIn, kit + "/test/probe.test.ts"]) fixture.write(file, probe)
  for (const folder of ci.planner.discovery.extension) fixture.write("apps/extension/" + folder + "/probe.test.ts", probe)
  const base = fixture.commit("legacy CI paths and discovery")
  fixture.git("mv", "_github", ".github")
  const replacement = "apps/extension/test/capture/example.test.ts"
  fixture.git("mv", retired, replacement)
  fixture.write(".github/scripts/config.json", JSON.stringify(ci))
  fixture.write(".github/scripts/test-inputs.json", JSON.stringify({
    [planner]: [".github/workflows/ci.yml"], [commit]: [".github/workflows/release.yml"],
  }))
  const head = fixture.commit("move workflows and the extension test out of its retired folder")
  const initial = select(fixture.root, [ci.planner.planFlag, base, head])
  expect(initial.status, initial.stderr).toBe(0)
  expect(initial.install).toBe("true")
  expect(initial.checks).toEqual([ci.checks.lint, ci.checks.quality, ci.checks.affected])
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  const plan = readSelection(result.stdout, [ci.checks.lint, ci.checks.quality, ci.checks.affected], base, head)
  expect(plan.files).toEqual([
    { file: replacement, owner: "@easter-review-desk/extension#test", reasons: [replacement, retired] },
    { file: planner, owner: ci.checks.affected, reasons: [".github/workflows/ci.yml", "_github/workflows/ci.yml"] },
    { file: workflow, owner: "@easter-review-desk/test-kit#test", reasons: ["_github/scripts/dependency.ts", "_github/scripts/reader.ts"] },
    { file: commit, owner: "@easter-review-desk/test-kit#test", reasons: [".github/workflows/release.yml"] },
  ])
  expect(plan.tasks.filter(id => id.endsWith("#test"))).toEqual(tasks("extension#test test-kit#test"))
  expect(plan.checks).toEqual([ci.checks.lint, ci.checks.quality, ci.checks.affected])
}))

it.effect.each(["_github/workflows/unknown.yml", ".github/workflows/unknown.yml"])(
  "rejects an unclassified workflow at %s", path => withFixtureEffect(fixture => {
    fixture.write(path, "name: unknown")
    const head = fixture.commit("unclassified workflow")
    const result = select(fixture.root, [ci.planner.selectionFlag, fixture.head, head])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("Unclassified test input " + path)
  }))

it.effect("rejects deleted CI inputs without a classified replacement", () => withFixtureEffect(fixture => {
  const unknown = "_github/workflows/unknown.yml"
  fixture.write(unknown, "name: unknown")
  const base = fixture.commit("legacy unclassified workflow")
  fixture.git("rm", unknown)
  const result = select(fixture.root, [ci.planner.selectionFlag, base, fixture.commit("delete unknown workflow")])
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("Unclassified test input " + unknown)
}))

it.effect("uses only the merge base discovery while rejecting retired options at the head", () => withFixtureEffect(fixture => {
  const settings = ".github/scripts/config.json"
  const file = "apps/extension/test/retired/old.test.ts"
  const discovery = { ...ci.planner.discovery, extension: ["test/retired"] }
  const old = JSON.stringify({
    ...ci, controller: { ...ci.controller, retiredSlots: 1 }, planner: { ...ci.planner, discovery, retiredShards: 1 },
  })
  fixture.write(settings, old)
  fixture.write(file, probe)
  const base = fixture.commit("old discovery and controller settings")
  fixture.git("rm", file)
  fixture.write("apps/extension/test/capture/old.test.ts", probe)
  fixture.write(settings, JSON.stringify(ci))
  const head = fixture.commit("move the old test and remove retired settings")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  fixture.write(settings, old)
  const invalid = select(fixture.root, [ci.planner.selectionFlag, head, fixture.commit("restore retired settings")])
  expect(invalid.status).toBe(2)
  expect(invalid.stderr).toContain("Unknown CI setting: retiredSlots")
}))

it.effect("validates the full discovery subtree even when reading an older revision", () => Effect.sync(() => {
  const { discovery } = ci.planner
  const decode = (value: unknown) => decodeDiscovery(JSON.stringify({ planner: { discovery: value } }))
  expect(decode(discovery)).toEqual(discovery)
  expect(decodeDiscovery('{"controller":{"discovery":null}}')).toEqual(discovery)
  expect(decode(undefined)).toEqual(discovery)
  for (const invalid of [null, false, 1, [], "bad"]) {
    expect(() => decodeDiscovery(JSON.stringify(invalid))).toThrow()
    expect(() => decodeDiscovery(JSON.stringify({ planner: invalid }))).toThrow()
    expect(() => decode(invalid)).toThrow()
  }
  for (const change of [
    { extension: undefined }, { extension: [] }, { testKit: ["ci", "ci/affected"] },
    { affected: "../outside" }, { affected: "outside/tests" }, { extension: ["test", "test"] },
    { optionalTestKit: ["ci"] }, { optIn: [planner] }, { unknown: true },
  ]) expect(() => decode({ ...discovery, ...change })).toThrow()
}))

describe("uses a retired npm check only for deletions from its merge base directory", () => {
  const history = Effect.gen(function* () {
    const fixture = yield* scopedFixture
    const settings = ".github/scripts/config.json"
    const graph = turboConfig(fixture.root)
    const name = "prototype"
    const directory = "docs/" + name
    const page = directory + "/index.html"
    const neighbor = directory + "-next/index.html"
    const previous = {
      ...ci, checks: { ...ci.checks, [name]: name },
      root: { ...ci.root, [name]: directory, [name + "Steps"]: [["ci"], ["run", "build"]] },
    }
    fixture.write(page, "original")
    fixture.write(settings, JSON.stringify(previous))
    const direct = Object.fromEntries(Object.entries(graph.tasks).filter(([task]) => !task.startsWith("//#check:")))
    fixture.write(ci.planner.graph, JSON.stringify({ ...graph, tasks: direct }))
    const standalone = fixture.commit("run root checks directly before Turbo cached them")
    fixture.write(ci.planner.graph, JSON.stringify(graph))
    const missingTask = fixture.commit("directory without its task")
    fixture.write(ci.planner.graph, JSON.stringify({ ...graph, tasks: { ...graph.tasks, ["//#check:" + name]: {} } }))
    fixture.write(settings, JSON.stringify(ci))
    const missingCheck = fixture.commit("task without its root check")
    fixture.write(settings, JSON.stringify({ ...previous, root: { ...previous.root, [name + "Steps"]: [["run"]] } }))
    const missingScript = fixture.commit("npm step without a script")
    fixture.write(settings, JSON.stringify({ ...previous, root: { ...previous.root, [name + "Steps"]: [["run", "--help"]] } }))
    const invalidScript = fixture.commit("npm option instead of a script")
    fixture.write(settings, JSON.stringify(previous))
    const base = fixture.commit("npm check for the documentation package")
    fixture.write(neighbor, "different directory")
    const adjacent = fixture.commit("neighboring package")
    fixture.git("rm", neighbor)
    fixture.write(ci.planner.graph, JSON.stringify(graph))
    fixture.write(settings, JSON.stringify(ci))
    fixture.append(page, "changed")
    const changed = fixture.commit("orphaned page")
    fixture.git("rm", page)
    const removed = fixture.commit("remove package and check")
    const added = directory + "/new.html"
    fixture.write(added, "original")
    const renamed = fixture.commit("same bytes at an unclassified path")
    return {
      root: fixture.root, name, page, neighbor, added,
      standalone, missingTask, missingCheck, missingScript, invalidScript, base, adjacent, changed, removed, renamed,
    }
  })
  let revisions: Effect.Success<typeof history>
  beforeAll(() => Effect.gen(function* () {
    revisions = yield* history
  }))

  for (const [from, to, input] of [
    ["missingTask", "removed", "page"], ["missingCheck", "removed", "page"], ["missingScript", "removed", "page"],
    ["invalidScript", "removed", "page"], ["adjacent", "removed", "neighbor"], ["base", "changed", "page"],
    ["base", "renamed", "added"],
  ] as const) {
    it.effect(`rejects the unclassified ${input} between ${from} and ${to}`, () => Effect.sync(() => {
      const invalid = select(revisions.root, [ci.planner.selectionFlag, revisions[from], revisions[to]])
      expect(invalid.status, invalid.stderr).toBe(2)
      expect(invalid.stderr).toContain("Unclassified test input " + revisions[input])
    }))
  }
  for (const from of ["standalone", "base"] as const) {
    for (const flag of [ci.planner.planFlag, ci.planner.selectionFlag]) {
      it.effect(`drops the retired check from ${from} with ${flag}`, () => Effect.sync(() => {
        const result = select(revisions.root, [flag, revisions[from], revisions.removed])
        expect(result.status, result.stderr).toBe(0)
        expect(result.checks).not.toContain(revisions.name)
      }))
    }
  }
})

it.effect("keeps a removed npm package in selection without requiring it in the current cache", () =>
  withFixtureEffect(async fixture => {
    const settings = ".github/scripts/config.json"
    const graph = turboConfig(fixture.root)
    const name = "prototype"
    const directory = "docs/" + name
    const input = directory + "/sample.ts"
    const previous = {
      ...ci, checks: { ...ci.checks, [name]: name },
      root: { ...ci.root, [name]: directory, [name + "Steps"]: [["ci"], ["run", "build"]] },
    }
    fixture.write(settings, JSON.stringify(previous))
    fixture.write(ci.planner.graph, JSON.stringify({ ...graph, tasks: { ...graph.tasks, ["//#check:" + name]: {} } }))
    fixture.write(input, "export {}")
    fixture.write(source, "export {}")
    fixture.write(server, `import "../../../${input}"\nimport "../src/item.ts"\n` + probe)
    const base = fixture.commit("consumer reads the npm sample and a local input")
    fixture.write(settings, JSON.stringify(ci))
    fixture.write(ci.planner.graph, JSON.stringify(graph))
    fixture.git("rm", input, source)
    fixture.write(server, probe)
    const head = fixture.commit("retire the npm package and remove the local input")
    const result = await selectAsync(fixture.root, base, head)
    expect(result.status, result.stderr).toBe(0)
    const plan = readSelection(result.stdout, result.checks, base, head)
    const consumer = plan.files.find(entry => entry.file === server)
    expect(consumer?.reasons).toEqual([input, server, source].sort())
    expect(consumer?.historical).toEqual([input])
  }))

it.effect("uses the merge base browser inputs only for deleted files", () => withFixtureEffect(fixture => {
  const graph = turboConfig(fixture.root)
  // A .ts file would still belong to the colour literal scan.
  const input = "apps/extension/src/retired.mts"
  const task = "@easter-review-desk/test-kit#browser:live-page-marks"
  const panel = graph.tasks[task]
  const prior = { ...panel, inputs: [...panel?.inputs ?? [], `$TURBO_ROOT$/${input}`] }
  fixture.write(ci.planner.graph, JSON.stringify({ ...graph, tasks: { ...graph.tasks, [task]: prior } }))
  fixture.write(input, "export {}")
  const base = fixture.commit("old browser source")
  fixture.write(ci.planner.graph, JSON.stringify(graph))
  fixture.append(input, "\n")
  const orphan = fixture.commit("orphaned browser source")
  const invalid = select(fixture.root, ["--selection", base, orphan])
  expect(invalid.stderr).toContain("Unclassified test input " + input)
  fixture.git("rm", input)
  const removed = fixture.commit("retire browser source")
  for (const flag of ["--plan", "--selection"]) {
    const result = select(fixture.root, [flag, base, removed])
    expect(result.status, result.stderr).toBe(0)
  }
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
  const page = "apps/server/test/mcp/skill/expected.md"
  fixture.write(skill, probe)
  fixture.write(".github/scripts/config.json", JSON.stringify({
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
    [skill]: ["packages/hyper-transport/src/mcp/skill/register.ts", "apps/server/test/mcp/skill/expected.md"],
    "packages/contract/test/http/reviews/media.test.ts": ["packages/contract/test/http/reviews/samples.json"],
    "packages/contract/test/http/reviews/reviews.test.ts": ["packages/contract/test/http/reviews/samples.json"],
    [helper]: [".github/workflows/ci.yml", kit + "/package.json", "commitlint.config.mjs", ".github/scripts/commits/home-folder.mts",
      ".github/scripts/config.json"],
  }
  for (const [file, expected] of Object.entries(ledger)) {
    const actual = Object.entries(inputs).flatMap(([consumer, paths]) => matchesGlob(file, consumer) ? paths : [])
    expect(actual.sort(), file).toEqual(expected.toSorted())
  }
}))

it.effect("changes discovery through tracked settings and rejects stale directories", () => withFixtureEffect(fixture => {
  const file = "apps/extension/test/extra/new.test.ts"
  const settings = ".github/scripts/config.json"
  const discovery = { ...ci.planner.discovery, extension: [...ci.planner.discovery.extension, "test/extra"] }
  fixture.write(settings, JSON.stringify({ ...ci, planner: { ...ci.planner, discovery } }))
  const base = fixture.commit("include additional extension tests")
  fixture.write(file, probe)
  const head = fixture.commit("new test")
  const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
  expect(result.status, result.stderr).toBe(0)
  expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([
    { file, owner: "@easter-review-desk/extension#test", reasons: [file] },
  ])
  fixture.write(".github/scripts/test-inputs.json", "{}")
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
    fixture.write(".github/scripts/test-inputs.json", JSON.stringify(
      Object.fromEntries(Object.entries(inputs).filter(([key]) => key === harness || key.startsWith(directory))),
    ))
    const base = fixture.commit("installation harness")
    fixture.append(directory + name, "\n")
    const head = fixture.commit("change installation input")
    const result = select(fixture.root, [ci.planner.selectionFlag, base, head])
    expect(result.status, result.stderr).toBe(0)
    const files = readSelection(result.stdout, [ci.checks.quality], base, head).files
    expect(files.map(item => item.file)).toEqual([harness])
    expect(files[0]?.reasons).toEqual([directory + name])
  }))

it.effect("runs a planner-only edit once in the root check on both controllers", () =>
  withFixtureEffect(fixture => {
    fixture.write(planner, probe)
    const head = fixture.commit("planner only")
    const legacy = select(fixture.root, [fixture.head, head])
    expect(legacy.status, legacy.stderr).toBe(0)
    expect(legacy.tasks.filter(id => id.endsWith("#test"))).toEqual([])
    expect(legacy.checks).toEqual([ci.checks.quality, ci.checks.affected])
    const current = select(fixture.root, [ci.planner.selectionFlag, fixture.head, head])
    expect(current.status, current.stderr).toBe(0)
    const plan = readSelection(current.stdout, [ci.checks.quality], fixture.head, head)
    expect(plan.files.map(item => item.file)).toEqual([planner])
    expect(plan.checks).toEqual([ci.checks.quality, ci.checks.affected])
    expect(plan.tasks.filter(id => id.endsWith("#test"))).toEqual([])
  }))

it.effect.each(["", "18n", "-i18n", "i18n-", "i--18n", "I18n", "i18n_bad", "i18n/test", "i18n#test"])(
  "rejects the malformed workspace @easter-review-desk/%s", suffix => withFixtureEffect(fixture => {
    const name = "@easter-review-desk/" + suffix
    fixture.write("packages/i18n/package.json", JSON.stringify({ name }))
    const result = select(fixture.root, [ci.planner.selectionFlag, fixture.head, fixture.commit("invalid workspace")])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("Invalid workspace " + name)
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

it.effect("follows a local stylesheet without a dot prefix and a quoted image with parentheses", () =>
  withFixtureEffect(async fixture => {
    const test = "packages/theme/test/button.test.ts"
    const tokens = "packages/theme/src/tokens.css"
    const image = "packages/theme/src/icons(copy).svg"
    fixture.write(test, 'import "../src/button.css"')
    fixture.write("packages/theme/src/button.css", '@import "tokens.css";')
    fixture.write(tokens, 'button { background: url("icons(copy).svg?inline"); }')
    fixture.write(image, "<svg/>")
    const base = fixture.commit("nested local stylesheet and image")
    fixture.append(tokens, "\n")
    fixture.append(image, "\n")
    const head = fixture.commit("update both style inputs")
    const result = await selectAsync(fixture.root, base, head)
    expect(result.status, result.stderr).toBe(0)
    expect(readSelection(result.stdout, [ci.checks.quality], base, head).files).toEqual([
      { owner: "@easter-review-desk/theme#test", file: test, reasons: [image, tokens] },
    ])
  }))

it.effect("adds and removes a runtime catalogue and moves settings between two packages", () =>
  withFixtureEffect(async fixture => {
    const original = "packages/theme/settings.json"
    const moved = "packages/i18n/settings.json"
    const reader = "packages/theme/src/preferences.ts"
    const transferred = "packages/i18n/src/preferences.ts"
    const themeTest = "packages/theme/test/preferences.test.ts"
    fixture.write(original, "{}")
    fixture.write(reader, 'export const settings = () => Bun.file("../settings.json").json()')
    fixture.write(transferred, 'export const messages = () => Bun.file("../translation-catalogues/src/locales/hu/common.json").json()')
    fixture.write(themeTest, 'import "../src/preferences.ts"')
    fixture.write(catalogueTest, 'import "../src/preferences.ts"')
    fixture.write(".github/scripts/test-inputs.json", JSON.stringify({
      [reader]: [original], [transferred]: [moved, "packages/translation-catalogues/src/locales/**"],
    }))
    const before = fixture.commit("only the theme has settings")
    fixture.write(catalogue, '{"name":"Kontroll"}')
    const added = fixture.commit("add a runtime catalogue")
    fixture.git("mv", original, moved)
    const after = fixture.commit("transfer settings to translations")
    fixture.git("rm", catalogue)
    const removed = fixture.commit("drop the catalogue")
    const observed = async (base: string, head: string) => {
      const result = await selectAsync(fixture.root, base, head)
      expect(result.status, result.stderr).toBe(0)
      return readSelection(result.stdout, [ci.checks.quality], base, head).files
    }
    const translation = { owner: "@easter-review-desk/i18n#test", file: catalogueTest }
    expect(await observed(before, added)).toEqual([{ ...translation, reasons: [catalogue] }])
    expect(await observed(added, after)).toEqual([
      { ...translation, reasons: [moved] },
      { owner: "@easter-review-desk/theme#test", file: themeTest, reasons: [original] },
    ])
    expect(await observed(after, removed)).toEqual([{ ...translation, reasons: [catalogue] }])
  }))

it.effect("separates inherited inputs when a test changes package and retains a current shared input", () =>
  withFixtureEffect(async fixture => {
    const next = "packages/theme/test/moved.test.ts"
    const manifest = "apps/server/package.json"
    fixture.write(shared, "export {}")
    fixture.write(server, `import "../../../${shared}"\n` + probe)
    const base = fixture.commit("consumer in server")
    fixture.write(next, readFileSync(join(fixture.root, server), "utf8"))
    fixture.git("rm", server)
    fixture.append(manifest, "\n")
    fixture.append(shared, "\n")
    const head = fixture.commit("move the same test to another package")
    const selected = await selectAsync(fixture.root, base, head)
    expect(selected.status, selected.stderr).toBe(0)
    expect(readSelection(selected.stdout, [ci.checks.quality], base, head).files).toEqual([{
      owner: "@easter-review-desk/theme#test", file: next,
      reasons: [server, manifest, next, shared].sort(), historical: [server, manifest].sort(),
    }])
  }))

it.effect("keeps a removed workspace in the reasons without charging it to the current consumer", () =>
  withFixtureEffect(async fixture => {
    const name = "@easter-review-desk/domain-schemas"
    const manifest = "packages/domain-schemas/package.json"
    const input = "packages/domain-schemas/src/domain-schemas.ts"
    const sharedInput = "packages/domain-schemas/test/sample.json"
    const consumer = "apps/server/package.json"
    const settings = { name: "@easter-review-desk/server", scripts: { test: "echo test" } }
    fixture.write(consumer, JSON.stringify({ ...settings, dependencies: { [name]: "workspace:*" } }))
    fixture.write(manifest, JSON.stringify({ name, exports: { "./domain-schemas": "./src/domain-schemas.ts" } }))
    fixture.write(input, 'export const Language = "hu"')
    fixture.write(sharedInput, "{}")
    fixture.write(".github/scripts/test-inputs.json", JSON.stringify({ [server]: [sharedInput] }))
    fixture.write(server, 'import "@easter-review-desk/domain-schemas/domain-schemas"\n' + probe)
    const base = fixture.commit("consumer uses the former workspace")
    fixture.write(consumer, JSON.stringify(settings))
    fixture.write(manifest, JSON.stringify({ name }))
    fixture.git("rm", input)
    fixture.write(sharedInput, '{"message":2}')
    fixture.write(server, probe)
    const head = fixture.commit("remove the old public entry and its last import")
    const result = await selectAsync(fixture.root, base, head)
    expect(result.status, result.stderr).toBe(0)
    const selected = readSelection(result.stdout, [ci.checks.quality], base, head)
    expect(selected.files.find(item => item.file === server)).toEqual({
      file: server, owner: "@easter-review-desk/server#test",
      reasons: [server, consumer, input, manifest, sharedInput].sort(), historical: [input, manifest].sort(),
    })
  }))

it.effect("allows a retained test to become manual only when it is explicitly listed", () =>
  withFixtureEffect(async fixture => {
    const manual = "packages/test-kit/test/docs/record.test.ts"
    const settings = ".github/scripts/config.json"
    fixture.write(settings, JSON.stringify(ci))
    fixture.write(server, 'import "../../../.github/scripts/config.json"')
    fixture.write(manual, probe)
    const base = fixture.commit("automated documentation check")
    const discovery = { ...ci.planner.discovery, optIn: [...ci.planner.discovery.optIn, manual] }
    fixture.write(settings, JSON.stringify({ ...ci, planner: { ...ci.planner, discovery } }))
    fixture.append(manual, "\n")
    const head = fixture.commit("review the retained documentation check as opt-in")
    const result = await selectAsync(fixture.root, base, head)
    expect(result.status, result.stderr).toBe(0)
    expect(readSelection(result.stdout, [ci.checks.lint, ci.checks.quality], base, head).files.map(item => item.file))
      .toEqual([server])
    fixture.git("rm", manual)
    const removed = await selectAsync(fixture.root, base, fixture.commit("lose the manual check"))
    expect(removed.status).toBe(2)
    expect(removed.stderr).toContain("Missing test successor for " + manual)
  }))
