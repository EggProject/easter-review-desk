import { controlPackages } from "../src/client-fixture.ts"
import ledger from "../../../.github/scripts/test-inputs.json" with { type: "json" }
import { checks, ci, planner, telemetry } from "../../../.github/scripts/config.ts"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { afterEach, vi } from "vitest"
import * as importedConfig from "../../../.github/scripts/affected/turbo-inputs.ts"
import { readSelection } from "../../../.github/scripts/commits/local-ci-plan.ts"
import { isRootCheckId, type RootCheckId, rootChecks } from "../../../.github/scripts/affected/root-checks.ts"
import { main } from "../../../.github/scripts/affected/select.ts"
import { affectedTasks, selectedTasks } from "../../../.github/scripts/affected/turbo-tasks.ts"
import { affected } from "@easter-review-desk/browser-inputs/mock-tasks"
import { compareCoverage } from "../src/coverage.ts"
import { selectAsync, withFixtureEffect } from "../src/fixture.ts"
import { workspaceRoot } from "../src/planner-tests.ts"

const contract = "@easter-review-desk/contract"
const internationalization = "@easter-review-desk/i18n"
const markEngine = "@easter-review-desk/mark-engine"
const testKit = "@easter-review-desk/test-kit"
const web = "@easter-review-desk/web"
const server = "@easter-review-desk/server"
const extension = "@easter-review-desk/extension"
const deploy = "@easter-review-desk/deploy"
const theme = "@easter-review-desk/theme"

const plannerTests = "@easter-review-desk/planner-tests"
const packages = [
  "@easter-review-desk/browser-harness", "@easter-review-desk/browser-inputs", "@easter-review-desk/test-fixtures", plannerTests,
  contract, internationalization, markEngine, testKit, web, server, extension, deploy, theme,
  "@easter-review-desk/domain-schemas", "@easter-review-desk/http-contract", "@easter-review-desk/frame-messages",
  "@easter-review-desk/extension-messages", "@easter-review-desk/mcp-contract",
  "@easter-review-desk/theme-boot", "@easter-review-desk/theme-preferences",
  ...controlPackages.map(name => "@easter-review-desk/" + name),
  "@easter-review-desk/theme-registry", "@easter-review-desk/theme-styles",
  "@easter-review-desk/desk-navigation", "@easter-review-desk/review-state",
  "@easter-review-desk/deployment-settings", "@easter-review-desk/image-build", "@easter-review-desk/upgrade-checks",
  "@easter-review-desk/translation-catalogues", "@easter-review-desk/translations", "@easter-review-desk/catalogue-checks",
  "@easter-review-desk/storage", "@easter-review-desk/identity", "@easter-review-desk/submission-access",
  "@easter-review-desk/review-operations", "@easter-review-desk/event-delivery", "@easter-review-desk/hyper-transport",
  "@easter-review-desk/mark-anchor", "@easter-review-desk/mark-drawing", "@easter-review-desk/mark-target",
  "@easter-review-desk/chrome-integration", "@easter-review-desk/extension-sign-in",
  "@easter-review-desk/extension-mark-card", "@easter-review-desk/extension-options",
  "@easter-review-desk/extension-panel", "@easter-review-desk/extension-submit-feedback",
  "@easter-review-desk/extension-target-select",
  "@easter-review-desk/page-capture", "@easter-review-desk/tab-drafts",
]

function tasks(...entries: readonly string[]): string[] {
  return entries.toSorted((left, right) => left.localeCompare(right))
}

const contractTasks = tasks(
  `${contract}#build`,
  `${contract}#lint`,
  `${contract}#test`,
  `${contract}#typecheck`,
  `${extension}#build`,
  `${extension}#lint`,
  `${extension}#test`,
  `${extension}#typecheck`,
  `${internationalization}#build`,
  `${internationalization}#lint`,
  `${internationalization}#test`,
  `${internationalization}#typecheck`,
  `${markEngine}#build`,
  `${markEngine}#lint`,
  `${markEngine}#test`,
  `${markEngine}#typecheck`,
  `${server}#build`,
  `${server}#lint`,
  `${server}#test`,
  `${server}#typecheck`,
  `${testKit}#build`,
  `${testKit}#lint`,
  `${testKit}#test`,
  `${testKit}#typecheck`,
  `${web}#build`,
  `${web}#lint`,
  `${web}#test`,
  `${web}#typecheck`,
)

const testKitTasks = tasks(
  `${contract}#build`,
  `${contract}#lint`,
  `${contract}#typecheck`,
  `${internationalization}#build`,
  `${markEngine}#build`,
  `${markEngine}#lint`,
  `${markEngine}#typecheck`,
  `${server}#build`,
  `${server}#lint`,
  `${server}#test`,
  `${server}#typecheck`,
  `${testKit}#build`,
  `${testKit}#lint`,
  `${testKit}#test`,
  `${testKit}#typecheck`,
  `${web}#build`,
  `${web}#lint`,
  `${web}#typecheck`,
)

const sampleInputTasks = tasks(
  `${contract}#build`,
  `${internationalization}#build`,
  `${markEngine}#build`,
  `${server}#test`,
  `${testKit}#build`,
  `${web}#build`,
)

const allTasks = tasks(...packages.flatMap(name => [
  name + "#build", name + "#lint", name + "#typecheck", ...(name === plannerTests ? [] : [name + "#test"]),
]))

const toolchainTasks = tasks(
  ...packages.flatMap((name) => [`${name}#lint`, `${name}#typecheck`]),
)

const config = readFileSync(join(workspaceRoot, planner.graph), "utf8")
const kit = `${testKit}#test`
const build = `${contract}#build`
const base = "a".repeat(40)
const head = "b".repeat(40)
vi.mock(import("../../../.github/scripts/config.ts"), async original => {
  const settings = await original()
  return { ...settings, planner: {
    ...settings.planner, noTestInputs: [...settings.planner.noTestInputs, "docs/plan/page.md", "docs/evidence/issue-1/shot.png"],
  } }
})
// These cases isolate the outer Turbo graph and bootstrap decisions.
vi.mock("../../../.github/scripts/affected/test-plan.ts", () => ({
  testPlan: (root: string, range: { base: string, head: string }, paths: string[]) => ({
    tasks: selectedTasks(root, range.base, range.head),
    files: rootChecks(paths).includes(checks.affected)
      ? [{ file: "packages/planner-tests/test/select.test.ts", owner: checks.affected, reasons: paths }]
      : [],
    affected: rootChecks(paths).includes(checks.affected),
  }),
}))
const spawn = vi.hoisted(() => vi.fn())
vi.mock("node:child_process", async original => {
  const actual = await original<typeof import("node:child_process")>()
  return { ...actual, get spawnSync() { return spawn.getMockImplementation() ? spawn : actual.spawnSync } }
})
afterEach(() => {
  spawn.mockReset()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

it.effect("selects the server and its consumers for one Hyper source without running upstream tasks", () =>
  withFixtureEffect(async fixture => {
    const manifest = "vendor/hyper-effect/package.json"
    const entry = "vendor/hyper-effect/src/index.ts"
    const consumer = "apps/server/test/hyper.test.ts"
    fixture.write(manifest, readFileSync(join(workspaceRoot, manifest), "utf8"))
    fixture.write(consumer, 'import "@hyper/effect"\n')
    const previous = fixture.commit("server consumes Hyper")
    fixture.append(entry, "export const version = 2\n")
    const selection = await selectAsync(fixture.root, previous, fixture.commit("change only Hyper"))
    expect(selection.status, selection.stderr).toBe(0)
    expect(selection.tasks).toContain(`${server}#test`)
    expect(selection.tasks).toContain(`${server}#build`)
    expect(selection.tasks).toContain(`${server}#typecheck`)
    expect(selection.tasks).toContain(`${deploy}#build`)
    expect(selection.tasks).not.toContain("@hyper/effect#typecheck")
    expect(selection.tasks.filter(id => id.startsWith("@hyper/"))).toEqual([])
    expect(selection.tasks).not.toContain(`${extension}#test`)
  }))

function node(taskId: string, dependencies: string[] = [], inputs: Record<string, string> = {}) {
  return { taskId, dependencies, inputs, command: "run", directory: "pkg", resolvedTaskDefinition: { cache: true, inputs: [] } }
}

interface Scenario {
  paths: string[]
  before?: unknown[]
  after?: unknown[]
  previousConfig?: string
  shallow?: boolean
  missing?: string
}

function setup({ paths, before, after = [], previousConfig = config, shallow, missing }: Scenario) {
  vi.spyOn(process, "cwd").mockReturnValue(workspaceRoot)
  const result = (stdout: string, status = 0) => ({ stdout, status, stderr: "" })
  spawn.mockImplementation((cmd: string, args: string[], options: { cwd: string, env: NodeJS.ProcessEnv }) => {
    if (cmd === "git") {
      switch (args[0]) {
        case "rev-parse":
          if (args.includes("--is-shallow-repository")) return result(String(shallow ?? false))
          return result("commit", missing && args.includes(`${missing}^{commit}`) ? 1 : 0)
        case "diff":
          expect(args).toContain(`${base}...${head}`)
          return result(paths.join("\0"))
        case "merge-base":
          expect(options.cwd).toBe(workspaceRoot)
          expect(args).toEqual(["merge-base", base, head])
          return result("c".repeat(40) + "\n")
        case "clone":
          expect(args.slice(1)).toEqual([...planner.cloneFlags, "--", workspaceRoot, options.cwd])
          return result("")
        case "checkout":
          expect(args).toEqual(["checkout", "--detach", "c".repeat(40)])
          writeFileSync(join(options.cwd, planner.graph), previousConfig)
          return result("")
        default: throw new Error("unexpected Git command")
      }
    }
    expect(args).toContain("--dry=json")
    expect(options).toMatchObject({ maxBuffer: planner.maxBufferBytes, env: telemetry })
    if (!before) {
      expect(args).toContain(planner.affectedFlag)
      expect(options.env).toMatchObject({ [planner.baseVariable]: base, [planner.headVariable]: head })
    } else {
      expect(args).not.toContain(planner.affectedFlag)
    }
    return result(JSON.stringify({ tasks: options.cwd === workspaceRoot ? after : before, globalCacheInputs: {} }))
  })
}

async function select(plan = false, status = 0, detailed = false) {
  const output: string[] = []
  const errors: string[] = []
  vi.spyOn(console, "log").mockImplementation((line: string) => { output.push(line) })
  vi.spyOn(console, "error").mockImplementation((line: string) => { errors.push(line) })
  expect(await main(plan ? [planner.planFlag, base, head] : detailed ? [planner.selectionFlag, base, head] : [base, head]), errors.join("\n")).toBe(status)
  return { output, errors }
}

const cases = [
  { path: "packages/contract/src/index.ts", ids: contractTasks, checks: [checks.quality] },
  { path: "packages/test-kit/src/index.ts", ids: testKitTasks, checks: [checks.quality] },
  { path: "packages/test-kit/fixtures/prototype/media/recording.mp4", ids: sampleInputTasks, checks: [checks.quality] },
  { path: ".releaserc.json", ids: tasks(build, kit) },
  { path: "docs/plan/page.md", ids: [], install: false },
  { path: "tsconfig.base.json", ids: toolchainTasks, checks: [checks.quality] },
  { path: ".github/workflows/ci.yml", ids: [], checks: [checks.affected] },
  { path: "docs/evidence/issue-1/shot.png", ids: [], install: false },
  { path: `${ci.root.scripts}/browser/index.ts`, ids: [], checks: [checks.typecheck, checks.lint] },
  { path: `${ci.root.scripts}/${ci.root.qualityDir}/run.ts`, ids: [], checks: [checks.typecheck, checks.lint, checks.quality] },
  { path: planner.manifest, ids: [], checks: [checks.quality] },
  { path: "packages/contract/src/index.ts", second: "packages/mark-engine/src/index.ts", ids: contractTasks, checks: [checks.quality] },
]

it.effect.each(cases)("plans the complete SHA range for $path", ({ path, second, ids, checks = [], install = true }) =>
  Effect.promise(async () => {
    setup({ paths: second ? [path, second] : [path], after: ids.toReversed().map((id) => node(id)) })
    const roots = checks.map((id) => `check ${id}`)
    expect((await select(true)).output).toEqual([`install ${String(install)}`, ...roots])
    expect((await select()).output).toEqual([...ids.map((id) => `task ${id}`), ...roots])
  }))

it.effect.each(["local-ci-workflow", "local-ci-plan", "local-ci-status", "local-ci-execution", "local-ci"])(
  "selects test-kit for the controller input %s", (file) => Effect.promise(async () => {
    const paths = [`.github/scripts/commits/${file}.ts`]
    const selected = affected([kit], paths, true)
    setup({ paths, after: selected.map(({ taskId }) => node(taskId, [build])).concat(node(build)) })
    expect((await select()).output).toEqual([`task ${build}`, `task ${kit}`, `check ${checks.lint}`, `check ${checks.affected}`])
  }))

const lint = node(`${web}#lint`)
const source = node(build)
const catalogue = node(`${internationalization}#build`, [build])
const consumer = node(`${web}#build`, [build])
const end = node(`${server}#test`, [consumer.taskId])
const graph = [source, consumer, end, lint]
const changed = { ...source, resolvedTaskDefinition: { cache: false, inputs: [] } }
const rename = node(`${server}#lint`)
const chain = [build, consumer.taskId, end.taskId]
const full = allTasks.map((id) => id === kit ? node(id, [build], { "../../turbo.json": "old" }) : node(id))
const updated = full.map((task) => task.taskId === kit ? node(kit, [build], { "../../turbo.json": "new" }) : task)

const edits = [
  { label: "whitespace", before: full, after: updated, ids: [build, kit], previousConfig: config + "\n" },
  { label: "one definition", before: graph, after: [...graph.slice(0, 3), { ...lint, command: "new" }], ids: [lint.taskId] },
  { label: "transitive consumers", before: graph, after: [changed, consumer, end, lint], ids: chain },
  { label: "removed edge", before: graph, after: [changed, node(consumer.taskId), end, lint], ids: chain },
  { label: "new catalogue dependency", before: graph,
    after: [source, catalogue, node(consumer.taskId, [build, catalogue.taskId]), end, lint], ids: [...chain, catalogue.taskId] },
  { label: "add with prerequisites", before: [source, lint], after: graph, ids: chain },
  { label: "delete", before: graph, after: [node(consumer.taskId), end, lint], ids: [consumer.taskId, end.taskId] },
  { label: "rename", before: graph, after: [source, consumer, end, rename], ids: [rename.taskId] },
  { label: "mixed edits", before: graph, after: [source, node(consumer.taskId, [build], { shared: "1" }), end, lint],
    ids: chain, paths: ["shared"] },
  { label: "global", before: full, after: updated, ids: allTasks, previousConfig: '{"tasks":{},"globalEnv":["CI"]}' },
  { label: "empty definition", before: full.map((task) => task.taskId === kit ? { ...task, resolvedTaskDefinition: {} } : task), after: full, invalid: true as const },
  { label: "omitted registered base", before: full.filter((task) => task.taskId !== kit), after: full, invalid: true as const },
  { label: "unchanged", before: full, after: full, ids: [] },
  { label: "uncertain", before: graph, after: [{ ...source, inputs: undefined }, consumer, end, lint], invalid: true as const },
]

it.effect.each(edits)("compares resolved graphs for $label", (edit) =>
  Effect.promise(async () => {
    if (edit.after.length < allTasks.length) {
      vi.spyOn(importedConfig, "turboConfig").mockImplementation((root) => ({
        tasks: Object.fromEntries((root === workspaceRoot ? edit.after : edit.before).map(({ taskId }) => [taskId, {}] as const)),
      }))
    }
    setup({ ...edit, paths: [planner.graph, ...edit.paths ?? []] })
    if (edit.invalid) {
      const result = await select(false, 2)
      expect(result.errors).toEqual(["affected: incomplete Turbo comparison"])
      expect(result.output).toEqual([])
      return
    }
    expect((await select()).output).toEqual([...tasks(...edit.ids).map((id) => `task ${id}`), `check ${checks.affected}`])
  }))

it.effect("keeps browser file selection narrow and follows changed prerequisite definitions", () =>
  Effect.sync(() => {
    const names = [`${testKit}#browser:image-pair`, `${testKit}#browser:app-shell`] as const
    const suites = names.map((id) => node(id, [build]))
    const before = [source, ...suites]
    const paths = [planner.graph, "apps/web/other.ts"]
    const previousConfig = JSON.stringify({ ...importedConfig.turboConfig(workspaceRoot), tasks: Object.fromEntries(names.map((name) => [name, {}])) })
    setup({ paths, before, previousConfig, after: [node(build, [], { other: "2" }), ...suites] })
    expect(affectedTasks(workspaceRoot, base, head, names, true)).toEqual([])
    setup({ paths, before, previousConfig, after: [changed, ...suites] })
    expect(affectedTasks(workspaceRoot, base, head, names, true)).toEqual(suites)
    setup({ paths, previousConfig, before: before.slice(0, 2), after: before })
    expect(() => affectedTasks(workspaceRoot, base, head, names, true)).toThrow("incomplete Turbo comparison")
    setup({ paths, previousConfig: previousConfig.replace(`,"${names[1]}":{}`, ""), before: before.slice(0, 2), after: before })
    expect(affectedTasks(workspaceRoot, base, head, names, true)).toEqual(suites.slice(1))
  }))

it.effect.each([
  { shallow: true, reason: "shallow" },
  { missing: base, reason: "not present" },
  { missing: head, reason: "not present" },
  { after: [source, source], reason: "duplicate" },
  { after: [consumer], reason: "invalid Turbo dependency" },
  { after: [node(build, [build])], reason: "invalid Turbo dependency" },
  { after: [{}], reason: "task list" },
])("rejects $reason before emitting tasks", (scenario) =>
  Effect.promise(async () => {
    setup({ ...scenario, paths: [planner.graph], before: graph })
    const result = await select(false, 2)
    expect(result.output).toEqual([])
    expect(result.errors.join(" ")).toContain(scenario.reason)
  }))

it.effect.each(["custom-turbo", "", undefined])("resolves the Turbo override %# and requests direct tasks", (override) =>
  Effect.sync(() => {
    vi.stubEnv(planner.turboOverride, override)
    vi.stubEnv(planner.baseVariable, "stale")
    vi.stubEnv(planner.headVariable, "stale")
    setup({ paths: ["file"] })
    affectedTasks(workspaceRoot, base, head, ["build"], true)
    expect(spawn).toHaveBeenLastCalledWith(override || join(workspaceRoot, planner.localTurbo),
      ["run", "build", planner.affectedFlag, planner.onlyFlag, "--dry=json"], expect.anything())
  }))

// Frozen protocol fixture from the local-ci-plan.ts reader at 0f3ce1c1.
const taskId = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*#[a-zA-Z0-9_][a-zA-Z0-9_:-]*$/u
interface Plan {
  readonly install: boolean
  readonly checks: readonly RootCheckId[]
}
function unique(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length
}

function lines(output: string): string[] {
  return output.trimEnd() === "" ? [] : output.trimEnd().split("\n")
}

function readPlan(output: string): Plan {
  const [install, ...rest] = lines(output)
  const checks = rest.map((line) => line.startsWith("check ") ? line.slice(6) : "")
  if ((install !== "install true" && install !== "install false") || !checks.every(isRootCheckId) ||
      !unique(checks) || (install === "install false" && checks.length !== 0)) {
    throw new Error("invalid affected install or root-check plan")
  }
  return { install: install === "install true", checks }
}

function readTasks(output: string, checks: readonly RootCheckId[]): readonly string[] {
  const entries = lines(output)
  const tasks = entries.filter((entry) => entry.startsWith("task ")).map((entry) => entry.slice(5))
  if (!unique(tasks) || !tasks.every(id => taskId.test(id)) ||
      JSON.stringify(entries) !== JSON.stringify([
        ...tasks.map((id) => `task ${id}`), ...checks.map((id) => `check ${id}`),
      ])) {
    throw new Error("invalid affected task plan or inconsistent root checks")
  }
  return tasks
}

it.effect("serves ordered legacy checks and supplies file ownership only on request", () =>
  Effect.promise(async () => {
    setup({ paths: [".github/workflows/ci.yml", ".agents/skills/sample/scripts/index.mjs"], after: [] })
    const plan = readPlan((await select(true)).output.join("\n"))
    expect(plan.checks).toEqual([checks.affected, checks.skillTests])
    const legacy = (await select()).output.join("\n")
    expect(readTasks(legacy, plan.checks)).toEqual([])
    expect(() => readSelection(legacy, plan.checks, base, head)).toThrow("Missing test selection")
    expect(() => readSelection("selection {}", plan.checks, base, head)).toThrow("Invalid test selection")
    const detailed = (await select(false, 0, true)).output.join("\n")
    expect(readSelection(detailed, plan.checks, base, head).tasks).toEqual([])
  }))

it.effect("selects extension screen text and style readers for each changed source", () =>
  withFixtureEffect(async fixture => {
    const screens = ["mark-card", "options", "panel", "submit-feedback", "target-select"]
    const scripts = screens.map(name => "packages/extension-" + name + "/src/" + name + ".ts")
    const styles = screens.map(name => "packages/extension-" + name + "/src/" + name + ".css")
    const translation = "packages/i18n/test/cli.test.ts"
    const colors = "packages/theme/test/literals.test.ts"
    const registration = "packages/test-kit/ci/browser/registration.test.ts"
    fixture.write(".github/scripts/test-inputs.json", JSON.stringify(ledger))
    for (const path of [...scripts, translation, colors, registration]) fixture.write(path, "export {}")
    for (const path of styles) fixture.write(path, ".control {}")
    const base = fixture.commit("register the extension screens and readers")
    for (const path of [...scripts, ...styles]) fixture.append(path, "\n")
    const head = fixture.commit("change every extension screen and style")
    const result = await selectAsync(fixture.root, base, head)
    expect(result.status, result.stderr).toBe(0)
    const selection = readSelection(result.stdout, [checks.quality], base, head).files
    const reasons = (file: string) => selection.find(test => test.file === file)?.reasons
    expect(reasons(translation)).toEqual(scripts)
    expect(reasons(colors)).toEqual([...scripts, ...styles].toSorted())
    expect(reasons(registration)).toEqual([...scripts, ...styles].toSorted())
  }))

it.effect("selects the local Compose command test when only its entry point changes", () =>
  withFixtureEffect(async fixture => {
    const entry = "apps/deploy/src/local-compose.ts"
    const command = "apps/deploy/test/process/local-compose.test.ts"
    const work = "apps/deploy/test/package/work.test.ts"
    fixture.write(".github/scripts/test-inputs.json", JSON.stringify(ledger))
    for (const path of [entry, command, work, "apps/deploy/test/package/build.test.ts"]) fixture.write(path, "export {}")
    const base = fixture.commit("register the deployment commands")
    fixture.append(entry, "\n")
    const head = fixture.commit("change the local Compose command")
    const result = await selectAsync(fixture.root, base, head)
    expect(result.status, result.stderr).toBe(0)
    expect(readSelection(result.stdout, [checks.quality], base, head).files).toEqual([
      { file: work, owner: deploy + "#test", reasons: [entry] },
      { file: command, owner: deploy + "#test", reasons: [entry] },
    ])
  }))

it.effect("retains migration, save, bundled smoke, dialect golden and backup readers together", () =>
  withFixtureEffect(async fixture => {
    const migration = "packages/storage/src/storage/migrations/review.ts"
    const store = "apps/server/src/runtime/store.ts"
    const archiveChecksum = "packages/review-operations/src/reviews/batch/archive-checksum.ts"
    const save = "packages/review-operations/src/reviews/intake/save.ts"
    const settings = "apps/server/config.json"
    const bundle = "apps/server/test/runtime/bundle-assets.test.ts"
    const backup = "apps/deploy/test/compose/nas-model.test.ts"
    const readers = ["storage/migrations", "storage/dialects", "runtime/migrations", "reviews/intake/video"]
    fixture.write(migration, "export const version = 1")
    fixture.write(save, "export const media = 'review'")
    fixture.write(settings, '{"media":"media"}')
    for (const input of ["packages/storage/package.json", "packages/review-operations/package.json", store, archiveChecksum]) {
      fixture.write(input, readFileSync(join(workspaceRoot, input), "utf8"))
    }
    fixture.write("packages/storage/src/runtime/migrations.ts", 'import "../storage/migrations/review.ts"')
    fixture.write("packages/review-operations/src/reviews/batch/archive.ts", "export {}")
    fixture.write("packages/review-operations/src/review-operations.ts", 'import "./reviews/intake/save.ts"')
    fixture.write("apps/server/src/main.ts", 'import "./runtime/store.ts"\nimport "@easter-review-desk/review-operations/review-operations"')
    fixture.write("apps/server/vitest.config.ts", 'import "./config.json"')
    fixture.write(".github/scripts/test-inputs.json", JSON.stringify(ledger))
    for (const reader of readers) {
      const entry = reader === "reviews/intake/video" ? "@easter-review-desk/review-operations/review-operations"
        : reader === "runtime/migrations" ? "../../src/runtime/store.ts" : "@easter-review-desk/storage/review"
      fixture.write("apps/server/test/" + reader + ".test.ts", 'import "' + entry + '"')
    }
    fixture.write(bundle, "export {}")
    fixture.write(backup, 'import "../../../server/config.json"')
    fixture.write("apps/deploy/test/compose/local-model.test.ts", "export {}")
    const base = fixture.commit("consumer controls for the review store")
    const changes = [migration, save, settings, store, archiveChecksum]
    for (const input of changes) fixture.append(input, "\n")
    const head = fixture.commit("migrate and save to the configured storage")
    const result = await selectAsync(fixture.root, base, head)
    expect(result.status, result.stderr).toBe(0)
    const selection = readSelection(result.stdout, [checks.quality], base, head)
    const required = [
      { file: backup, owner: deploy + "#test" },
      { file: bundle, owner: server + "#test" },
      ...readers.map(reader => ({ file: "apps/server/test/" + reader + ".test.ts", owner: server + "#test" })),
    ]
    expect(selection.files.map(({ file, owner }) => ({ file, owner }))).toEqual(required.sort((a, b) => a.file.localeCompare(b.file)))
    expect(selection.files.find(item => item.file === bundle)?.reasons).toEqual(changes.toSorted())
    expect(selection.files.find(item => item.file === backup)?.reasons).toEqual([settings])
    expect(selection.files.find(item => item.file === "apps/server/test/runtime/migrations.test.ts")?.reasons)
      .toEqual([store, archiveChecksum, migration, settings].sort())
    const missing = selection.files.filter(item => item.file !== backup)
    expect(() => { compareCoverage(required, missing, missing) }).toThrow("plan missing " + deploy + "#test " + backup)
  }))

it.effect.each([null, "before", [], [42], ["unknown"], ["before", "before"]])(
  "rejects malformed or unselected historical causes %#", historical => Effect.sync(() => {
    const owner = server + "#test"
    const file = { file: "apps/server/test/upgrade.test.ts", owner, reasons: ["before", "after"], historical }
    const selection = "selection " + JSON.stringify({ base, head, files: [file] }) + "\ntask " + owner
    expect(() => readSelection(selection, [], base, head)).toThrow("Invalid historical test inputs")
  }))
