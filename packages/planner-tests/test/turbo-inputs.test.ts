import { ci, planner } from "../../../.github/scripts/config.ts"
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { needsDependencies } from "../../../.github/scripts/affected/select.ts"
import { expect, it } from "@effect/vitest"
import { isTurboRootInput, turboRootInputs } from "../../../.github/scripts/affected/turbo-inputs.ts"
import { isRecord } from "@easter-review-desk/browser-harness/guards"
import { workspaceRoot } from "../src/planner-tests.ts"
import { readBrowserMatrix, readSelection, readSummary } from "../../../.github/scripts/commits/local-ci-plan.ts"
import { planConsumers, run, select, turboBin, withFixtureEffect } from "../src/fixture.ts"
import { buttonBuild, clientFixture, extensionTask, extensionTest, themeBuild, webBuild, webTask, webTest } from "../src/client-fixture.ts"

it.effect("reads the root inputs of the task graph and matches changed paths against them", () =>
  Effect.sync(() => {
    const inputs = turboRootInputs(workspaceRoot)

    expect(inputs).toContain(".releaserc.json")
    expect(inputs).toContain("packages/test-kit/fixtures/prototype/media/**")
    expect(isTurboRootInput(".releaserc.json", inputs)).toBe(true)
    expect(isTurboRootInput("packages/test-kit/fixtures/prototype/media/recording.mp4", inputs)).toBe(true)
    expect(isTurboRootInput("README.md", inputs)).toBe(false)
  }))

function inputsFor(config: unknown) {
  const folder = mkdtempSync(join(tmpdir(), "root-inputs-"))
  try {
    writeFileSync(join(folder, planner.graph), JSON.stringify(config))
    return turboRootInputs(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

it.effect("installs for a global dependency alone", () =>
  Effect.sync(() => {
    const inputs = inputsFor({ tasks: {}, globalDependencies: ["policy.txt", "shared/**"] })
    expect(needsDependencies(["policy.txt"], [], [], inputs)).toBe(true)
    expect(needsDependencies(["shared/file"], [], [], inputs)).toBe(true)
    expect(needsDependencies(["unmatched"], [], [], inputs)).toBe(false)
  }))

it.effect.each([
  {}, { tasks: [] }, { tasks: { build: [] } }, { tasks: { build: { inputs: [1] } } },
  { tasks: {}, globalDependencies: "file" }, { tasks: {}, globalDependencies: [null] },
])("rejects malformed configuration %#", (config) =>
  Effect.sync(() => {
    expect(() => inputsFor(config)).toThrow(`${planner.graph} has no task list`)
  }))

it.effect.each([false, true])("tracks the same client inputs across the button split (separate = %s)", separate =>
  withFixtureEffect(async fixture => {
    const paths = clientFixture(fixture, separate)
    let base = fixture.commit("two clients, one dialog and one independent suite")
    for (const [kind, path] of Object.entries(paths)) {
      fixture.append(path, "\n")
      const head = fixture.commit("change " + kind)
      const [initial, selected, browser] = await planConsumers(fixture.root, base, head)
      for (const result of [initial, selected, browser]) expect(result.status, result.stderr).toBe(0)
      expect(initial.checks).toEqual([ci.checks.quality])
      const files = readSelection(selected.stdout, [ci.checks.quality], base, head).files
      const clients = [{ file: webTest, owner: webTask, reasons: [path] }]
      if (kind !== "screen") clients.unshift({ file: extensionTest, owner: extensionTask, reasons: [path] })
      expect(files, path).toEqual(clients)
      const groups = readBrowserMatrix(browser.stdout)
      expect(groups.flatMap(group => group.suites), path)
        .toEqual(kind === "screen" ? ["inbox"] : ["extension-capture", "inbox"])
      for (const group of groups) expect(group.prerequisites).toEqual([webBuild])
      base = head
    }
  }))

function cachedTasks(root: string, expected: string[], environment: NodeJS.ProcessEnv) {
  const reports = join(root, ".turbo/runs")
  const previous = new Set(readdirSync(reports))
  const result = run(turboBin, ["run", ...expected, "--summarize", "--cache=local:rw"], root, environment)
  expect(result.status, result.stderr).toBe(0)
  const created = readdirSync(reports).filter(file => !previous.has(file) && file.endsWith(".json"))
  expect(created).toHaveLength(1)
  const summary = readSummary(readFileSync(join(reports, created[0] ?? ""), "utf8"), expected)
  return new Map(summary.tasks.map(task => [task.taskId, task.cache]))
}

it.effect("restores selected outputs, reruns uncached tasks and invalidates transitive catalogue readers", () =>
  withFixtureEffect(fixture => {
    const { catalogue } = clientFixture(fixture, true)
    const base = fixture.commit("cacheable and uncached clients")
    fixture.append(catalogue, "\n")
    const head = fixture.commit("select the catalogue")
    const environment = { ...process.env, [planner.baseVariable]: base, [planner.headVariable]: head }
    delete environment.TURBO_FORCE
    const selected = select(fixture.root, [planner.selectionFlag, base, head])
    expect(selected.status, selected.stderr).toBe(0)
    const selection = readSelection(selected.stdout, [ci.checks.quality], base, head)
    const expected = [...new Set(selection.files.map(file => file.owner))].sort()
    expect(expected).toEqual([extensionTask, webTask])
    expect(selection.tasks.filter(id => id.endsWith("#test")).sort()).toEqual(expected)
    const execute = () => cachedTasks(fixture.root, expected, environment)
    const outputs = ["packages/mark-drawing/dist/label", "packages/theme-styles/dist/label",
      "apps/web/dist/label", "apps/extension/dist/label", "apps/web/dist/test", "apps/extension/dist/test"]
    fixture.write(".turbo/runs/.keep", "")
    const cold = execute()
    for (const file of outputs) rmSync(join(fixture.root, file))
    const warm = execute()
    const cacheable = [buttonBuild, themeBuild, webBuild, "@easter-review-desk/extension#build", extensionTask]
    for (const task of cacheable) {
      expect(cold.get(task), task).toBe("MISS")
      expect(warm.get(task), task).toBe("HIT")
    }
    expect(cold.get(webTask)).toBe("MISS")
    expect(warm.get(webTask)).toBe("MISS")
    for (const file of outputs) expect(readFileSync(join(fixture.root, file), "utf8").trim()).toBe('{"label":"Send"}')
    fixture.write(catalogue, '{"label":"Save"}')
    const updated = execute()
    for (const task of [...cacheable, webTask]) {
      expect(updated.get(task), task).toBe("MISS")
    }
    for (const file of outputs) expect(readFileSync(join(fixture.root, file), "utf8")).toBe('{"label":"Save"}')
    for (const result of [cold, warm, updated]) {
      expect([...result.keys()].some(task => task.includes("/deploy#"))).toBe(false)
    }
  }))

const catalogue = "translation-catalogues/src/locales/hu/common.json"
const core = "translations/src/runtime.ts"
const checks = "catalogue-checks/src/catalogue-checks.ts"
const registry = "theme-registry/config.json"
const styles = "theme-styles/src/themes/eggproject/mapping.css"
const preferences = "theme-preferences/src/theme-preferences.ts"
const boot = "theme-boot/src/vite/boot.ts"

it.effect.each([
  {
    label: "translation",
    readers: [
      { name: "translation-catalogues", inputs: [catalogue] },
      { name: "translations", inputs: [catalogue, core] },
      { name: "catalogue-checks", inputs: [checks] },
      { name: "i18n", inputs: [catalogue, core, checks] },
    ],
  },
  {
    label: "theme",
    readers: [
      { name: "theme-registry", inputs: [registry] },
      { name: "theme-styles", inputs: [registry, styles] },
      { name: "theme-preferences", inputs: [registry, preferences] },
      { name: "theme-boot", inputs: [registry, styles, preferences, boot] },
      { name: "theme", inputs: [registry, styles, preferences, boot] },
    ],
  },
])("restores each $label report and invalidates only readers of the changed input", ({ label, readers }) =>
  withFixtureEffect(fixture => {
    const report = ".turbo/vitest-report.json"
    const expected = readers.map(({ name }) => "@easter-review-desk/" + name + "#test")
    const environment = { ...process.env }
    delete environment.TURBO_FORCE
    const execute = () => cachedTasks(fixture.root, expected, environment)
    fixture.write(".turbo/runs/.keep", "")
    for (const { name, inputs } of readers) {
      const file = "packages/" + name + "/package.json"
      const manifest: unknown = JSON.parse(readFileSync(join(fixture.root, file), "utf8"))
      if (!isRecord(manifest) || !isRecord(manifest.scripts)) throw new Error("Missing scripts in " + file)
      fixture.write(file, JSON.stringify({ ...manifest, scripts: { ...manifest.scripts, test: "bun check.ts" } }))
      fixture.write("packages/" + name + "/check.ts",
        `const files = ${JSON.stringify(inputs)}
await Bun.write("${report}", JSON.stringify(await Promise.all(files.map(file => Bun.file("../" + file).text()))))`)
    }
    const changed = new Set(readers.flatMap(reader => reader.inputs))
    for (const input of changed) fixture.write("packages/" + input, "{}")
    fixture.commit(label + " reports")
    const cold = execute()
    for (const task of expected) expect(cold.get(task), task).toBe("MISS")
    for (const { name } of readers) rmSync(join(fixture.root, "packages", name, report))
    function verifyReports() {
      for (const { name, inputs } of readers) {
        const values = inputs.map(file => readFileSync(join(fixture.root, "packages", file), "utf8"))
        expect(readFileSync(join(fixture.root, "packages", name, report), "utf8"), name).toBe(JSON.stringify(values))
      }
    }
    const warm = execute()
    for (const task of expected) expect(warm.get(task), task).toBe("HIT")
    verifyReports()
    for (const input of changed) {
      fixture.append("packages/" + input, "\n")
      const result = execute()
      for (const { name, inputs } of readers) {
        const task = "@easter-review-desk/" + name + "#test"
        expect(result.get(task), task + " for " + input).toBe(inputs.includes(input) ? "MISS" : "HIT")
      }
      verifyReports()
    }
  }))

const connection = "extension-sign-in/src/extension-sign-in.ts"
const capture = "page-capture/src/page-capture.ts"
const drafts = "tab-drafts/src/tab-drafts.ts"
const integration = "chrome-integration/src/chrome-integration.ts"

const storage = "storage/src/storage.ts"
const identity = "identity/src/identity.ts"
const access = "submission-access/src/targets.ts"
const operations = "review-operations/src/review-operations.ts"
const delivery = "event-delivery/src/event-delivery.ts"

it.effect.each([
  {
    label: "extension",
    readers: [
      { name: "extension-sign-in", inputs: [connection] },
      { name: "page-capture", inputs: [connection, capture] },
      { name: "tab-drafts", inputs: [connection, capture, drafts] },
      { name: "chrome-integration", inputs: [connection, capture, drafts, integration] },
    ],
  },
  {
    label: "server",
    readers: [
      { name: "storage", inputs: [storage] },
      { name: "identity", inputs: [storage, identity] },
      { name: "submission-access", inputs: [access] },
      { name: "review-operations", inputs: [storage, access, operations] },
      { name: "event-delivery", inputs: [storage, access, operations, delivery] },
    ],
  },
])("restores each $label report and invalidates only readers of the changed input", ({ label, readers }) =>
  withFixtureEffect(fixture => {
    const report = ".turbo/vitest-report.json"
    const expected = readers.map(({ name }) => "@easter-review-desk/" + name + "#test")
    const environment = { ...process.env }
    delete environment.TURBO_FORCE
    const execute = () => cachedTasks(fixture.root, expected, environment)
    fixture.write(".turbo/runs/.keep", "")
    for (const { name, inputs } of readers) {
      const file = "packages/" + name + "/package.json"
      const manifest: unknown = JSON.parse(readFileSync(join(fixture.root, file), "utf8"))
      if (!isRecord(manifest) || !isRecord(manifest.scripts)) throw new Error("Missing scripts in " + file)
      fixture.write(file, JSON.stringify({ ...manifest, scripts: { ...manifest.scripts, test: "bun check.ts" } }))
      fixture.write("packages/" + name + "/check.ts",
        `const files = ${JSON.stringify(inputs)}
await Bun.write("${report}", JSON.stringify(await Promise.all(files.map(file => Bun.file("../" + file).text()))))`)
    }
    const changed = new Set(readers.flatMap(reader => reader.inputs))
    for (const input of changed) fixture.write("packages/" + input, "{}")
    fixture.commit(label + " reports")
    const cold = execute()
    for (const task of expected) expect(cold.get(task), task).toBe("MISS")
    verifyReports()
    for (const { name } of readers) rmSync(join(fixture.root, "packages", name, report))
    function verifyReports() {
      for (const { name, inputs } of readers) {
        const values = inputs.map(file => readFileSync(join(fixture.root, "packages", file), "utf8"))
        expect(readFileSync(join(fixture.root, "packages", name, report), "utf8"), name).toBe(JSON.stringify(values))
      }
    }
    const warm = execute()
    for (const task of expected) expect(warm.get(task), task).toBe("HIT")
    verifyReports()
    for (const input of changed) {
      fixture.append("packages/" + input, "\n")
      const result = execute()
      for (const { name, inputs } of readers) {
        const task = "@easter-review-desk/" + name + "#test"
        expect(result.get(task), task + " for " + input).toBe(inputs.includes(input) ? "MISS" : "HIT")
      }
      verifyReports()
    }
  }))
