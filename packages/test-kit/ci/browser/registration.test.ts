import { fixtureSettings } from "../../../../scripts/browser/fixture-settings.ts"
import { globSync, readFileSync, statSync } from "node:fs"
import { basename, join, matchesGlob, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import ts from "typescript"
import { vi } from "vitest"
import { undeclaredFiles } from "../../../../.github/scripts/check/task-inputs.ts"
import workspaceManifest from "../../../../package.json" with { type: "json" }
import taskGraphSettings from "../../../../turbo.json" with { type: "json" }
import { browserPlan } from "../../../../.github/scripts/affected/browser-plan.ts"
import { affectedTasks, taskGraph } from "../../../../.github/scripts/affected/turbo-tasks.ts"
import { affected, graph } from "@easter-review-desk/browser-inputs/mock-tasks"
import { browserReport } from "../../../../scripts/browser/shared-results.ts"
import { record } from "../../../../.github/scripts/commits/local-ci-plan.ts"
import { launch, playwrightArgs, prepareBrowserImage } from "../../../../scripts/browser/index.ts"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { importedInputs as collectInputs, styleReferences } from "@easter-review-desk/browser-inputs/inputs"
import { browserSuites } from "@easter-review-desk/browser-inputs/suites"
import { config as driver } from "../../browser/chrome-driver/config.ts"
import { config as smoke } from "../../browser/ci-browser-smoke/config.ts"
import { settings as themeScreens } from "../../browser/theme-screens/settings.ts"

function readInputs(suite: string, snapshotText?: string) {
  const uploadSource = suite === "batch-marking"
    ? readFileSync(new URL("../../browser/batch-marking/fixture.ts", import.meta.url), "utf8")
    : suite === "image-variants"
      ? readFileSync(new URL("../../browser/image-variants/fixture-source.ts", import.meta.url), "utf8")
      : ""
  return collectInputs(suite, {
    ...fixtureSettings, uploadSource,
    probe: themeScreens.probe.file, driverEvidence: driver.evidenceDirectory, smokeEvidence: smoke.evidenceFile,
  }, snapshotText)
}

const spawn = vi.hoisted(() => vi.fn<(command: string, args: string[]) => { status: number, stdout: string }>())
vi.mock("node:child_process", () => ({ spawnSync: spawn }))
vi.mock(import("../../../../.github/scripts/affected/git-range.mts"))
vi.mock(import("../../../../.github/scripts/affected/turbo-tasks.ts"))

const config = new URL("../../../../turbo.json", import.meta.url)
const manifest = new URL("../../package.json", import.meta.url)
const prototypeSnapshot = new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
const root = fileURLToPath(new URL("../../../../", import.meta.url))
const kit = fileURLToPath(new URL("../../", import.meta.url))
const rootPrefix = "$TURBO_ROOT$/"

// These entry points reach storage, HTTP MCP, web settings and the installed extension.
const applications = [
  { app: "server", sources: ["settings.ts"] },
  { app: "web", sources: ["config.ts"] },
  { app: "review-state", sources: ["config.ts", "lib/review-logic.ts", "lib/mark-colors.ts"] },
  { app: "extension", sources: ["config/settings.ts"] },
]

const suiteConfigs = new Set([
  "app-routes", "app-shell", "arrival-notification", "assembled-mcp",
  "batch-editor", "batch-marking", "batch-results", "batch-storage",
  "chrome-driver", "ci-browser-smoke", "command-palette", "decision-history",
  "decision-panel", "docker-deploy", "extension-capture", "extension-flows", "frame-messages", "html-anchor",
  "html-capture-errors", "html-mark-capture", "html-serving", "html-variants",
  "html-viewer", "i18n-screens", "image-crops", "image-marks", "image-pair",
  "image-variants", "inbox", "intake-observation", "lifecycle-observation",
  "live-page-marks", "live-page-submit", "live-state", "mark-storage",
  "media-http", "product-docs", "query-observation", "review-changes", "review-flows",
  "review-frame", "review-send", "server-restart", "session-announcement",
  "sse-reconnect", "submission-tools", "submissions", "text-diff", "theme-screens",
  "video-marks",
])

// Inspect the checkout once per suite. A changed fixture has its own dependency graph.
const suiteFiles = new Map(browserSuites().map(suite => [suite, Object.freeze(readInputs(suite))]))

function importedInputs(suite: string, snapshotText?: string) {
  if (snapshotText !== undefined) return readInputs(suite, snapshotText)
  const files = suiteFiles.get(suite)
  if (!files) throw new Error(`Unknown suite ${suite}`)
  return files
}

function discoverConfiguration(suite: string): string[] {
  const files = importedInputs(suite)
  const fixtures = "$TURBO_ROOT$/packages/test-fixtures/config/"
  const directory = ["extension-flows", "review-flows", "server-restart"].includes(suite) ? fixtures : "config/"
  const settings = `${directory}${suite}.json`
  return [
    "$TURBO_ROOT$/packages/browser-harness/config/shared.json",
    "$TURBO_ROOT$/packages/browser-harness/src/config.ts",
    ...files.filter((file) => (file.startsWith("config/") || file.startsWith(fixtures)) && file.endsWith(".json") && file !== settings),
    ...(suiteConfigs.has(suite) ? [settings] : []),
    ...applications.flatMap(({ app, sources }) => {
      const base = app === "review-state" ? rootPrefix + "packages/review-state/" : `${rootPrefix}apps/${app}/`
      const buildsWeb = app === "web" && files.includes(`${rootPrefix}apps/web/build-options.ts`)
      if (!buildsWeb && !sources.some((file) => files.includes(`${base}src/${file}`))) return []
      const decoder = app === "server" ? "src/settings.ts" : app === "extension" ? "src/config/settings.ts" : "src/config.ts"
      return [`${base}config.json`, base + decoder]
    }),
  ]
}

const configurations = new Map(browserSuites().map((suite) => [suite, discoverConfiguration(suite)]))

function configurationInputs(suite: string): string[] {
  const inputs = configurations.get(suite)
  if (!inputs) throw new Error(`Unknown suite ${suite}`)
  return inputs
}

function sharedInputs(suite: string): string[] {
  return [
    `browser/${suite}/**`,
    `goldens/${suite}/**`,
    "playwright.config.ts",
    ...configurationInputs(suite),
    "scripts/browser/**",
    "$TURBO_ROOT$/scripts/browser/**",
    "$TURBO_ROOT$/.github/workflows/ci.yml",
  ]
}

function browserEntries(text: string, key: string, prefix: string): readonly (readonly [string, string])[] {
  const source = ts.parseJsonText(key, text)
  const [statement] = source.statements
  if (statement === undefined || !ts.isExpressionStatement(statement) || !ts.isObjectLiteralExpression(statement.expression)) {
    throw new Error(`Missing JSON object for ${key}`)
  }
  const property = statement.expression.properties.find((entry) => entry.name?.getText(source) === JSON.stringify(key))
  if (property === undefined || !ts.isPropertyAssignment(property) || !ts.isObjectLiteralExpression(property.initializer)) {
    throw new Error(`Missing ${key}`)
  }
  return property.initializer.properties.flatMap((entry) => {
    if (!ts.isPropertyAssignment(entry) || !ts.isStringLiteral(entry.name) || !/(^|#)browser:/.test(entry.name.text)) {
      return []
    }
    expect(entry.name.text.startsWith(prefix), entry.name.text).toBe(true)
    return [[entry.name.text.slice(prefix.length), entry.initializer.getText(source)] as const]
  })
}

// The deployment suite builds an image and starts containers of the host, which no stored result can stand for.
// The theme screens require linux-arm64, and review-flows compares digests of pictures recorded there.
const hostedOnly = ["docker-deploy", "review-flows", "theme-screens"]

function verify(tasks: string, scripts: string): void {
  const suites = browserSuites()
  const registrations = browserEntries(tasks, "tasks", "@easter-review-desk/test-kit#browser:")
  const commands = browserEntries(scripts, "scripts", "browser:")
  expect(registrations.map(([suite]) => suite).sort()).toEqual(suites)
  expect(commands.map(([suite]) => suite).sort()).toEqual(suites)

  for (const suite of suites) {
    const task = registrations.find(([name]) => name === suite)?.[1]
    const script = commands.find(([name]) => name === suite)?.[1]
    const definition: unknown = JSON.parse(task ?? "null")
    const inputs: unknown = expect.arrayContaining(sharedInputs(suite))
    expect(definition).toMatchObject(hostedOnly.includes(suite) ? { cache: false, inputs }
      : { env: ["REVIEW_DESK_VERIFIED_INSTALL"], outputs: [browserReport(suite).slice("packages/test-kit/".length)], inputs })
    expect(record(definition) && definition.cache).toBe(hostedOnly.includes(suite) ? false : undefined)
    // Bun only prints its help and succeeds when the folder stands before run (oven-sh/bun#10333).
    expect(script).toBe(JSON.stringify(`bun run --cwd ../.. browser ${suite} --update-snapshots=none`))
  }
}

it.effect("registers exactly one task with its report and one script for each Playwright suite", () => Effect.sync(() => {
  verify(readFileSync(config, "utf8"), readFileSync(manifest, "utf8"))
  expect(browserSuites()).toContain("theme-screens")
  expect(browserSuites()).toContain("ci-browser-smoke")
  expect(browserSuites()).not.toContain("extension-install")
}))

it.effect("detects missing, duplicate and orphan registrations and missing inputs", () => Effect.sync(() => {
  const tasks = readFileSync(config, "utf8")
  const scripts = readFileSync(manifest, "utf8")
  const first = '"@easter-review-desk/test-kit#browser:image-pair":'
  expect(() => { verify(tasks.replace(first, '"unregistered":'), scripts) }).toThrow()
  expect(() => { verify(tasks, scripts.replace('"browser:image-pair":', '"unregistered":')) }).toThrow()
  expect(() => { verify(tasks.replace(first, `${first} {}, ${first}`), scripts) }).toThrow()
  expect(() => { verify(tasks.replace(first, `"browser:orphan": {}, ${first}`), scripts) }).toThrow()
  expect(() => { verify(tasks.replace(first, '"@easter-review-desk/test-kit#browser:orphan":'), scripts) }).toThrow()
  expect(() => { verify(tasks.replace('"browser/image-pair/**"', '"browser/orphan/**"'), scripts) }).toThrow()
}))

function inputsFor(definition: unknown): readonly string[] {
  if (typeof definition !== "object" || definition === null || !("inputs" in definition)
    || !Array.isArray(definition.inputs) || !definition.inputs.every((input) => typeof input === "string")) {
    throw new Error("Missing task inputs")
  }
  return definition.inputs
}

function verifyInputs(suite: string, inputs: readonly string[], snapshotText?: string): void {
  const expected = new Set(importedInputs(suite, snapshotText))
  const shared = sharedInputs(suite)
  for (const input of configurationInputs(suite)) expected.add(input)
  const exact = new Set(inputs)
  const patterns = inputs.filter((input) => /[*?\[{}()]/.test(input))
  const extra = inputs.filter((input) => !shared.includes(input)).flatMap((input) => {
    if (/[*?\[]/.test(input)) return [input]
    const fromRoot = input.startsWith(rootPrefix)
    const cwd = fromRoot ? root : kit
    const file = fromRoot ? input.slice(rootPrefix.length) : input
    const paths = file.includes("{") ? globSync(file, { cwd }) : [file]
    const files = paths.filter((path) => statSync(join(cwd, path), { throwIfNoEntry: false })?.isFile())
      .map((path) => fromRoot ? rootPrefix + path : path)
    // The paths expanded for the extra-file check also prove which inputs are present.
    for (const path of files) exact.add(path)
    return files.length === 0 ? [input] : files.filter((path) =>
      !expected.has(path) && !shared.some((pattern) => matchesGlob(path, pattern)))
  }).sort()
  const missing = [...expected].filter((file) => !exact.has(file) && !patterns.some((input) => matchesGlob(file, input)))
  if (missing.length > 0 || extra.length > 0) {
    throw new Error(`${suite} inputs: missing [${missing.join(", ")}], extra [${extra.join(", ")}]`)
  }
}

it.effect.each(browserSuites())("declares exactly the transitive inputs of %s", (suite) =>
  Effect.sync(() => {
    const tasks: Readonly<Record<string, unknown>> = taskGraphSettings.tasks
    verifyInputs(suite, inputsFor(tasks["@easter-review-desk/test-kit#browser:" + suite]))
  }))

it.effect("rejects a missing transport input and accepts the restored graph", () => Effect.sync(() => {
  const suite = "assembled-mcp"
  const transport = rootPrefix + "packages/hyper-transport/src/server.ts"
  const inputs = taskGraphSettings.tasks["@easter-review-desk/test-kit#browser:assembled-mcp"].inputs
  const incomplete = inputs.filter((item) => !matchesGlob(transport, item))
  expect(() => { verifyInputs(suite, incomplete) }).toThrow(transport)
  verifyInputs(suite, inputs)
}))

it.effect("selects every browser task for either shared configuration path alone", () => Effect.sync(() => {
  const ids = browserSuites().map((suite) => `@easter-review-desk/test-kit#browser:${suite}`)
  for (const path of ["packages/browser-harness/config/shared.json", "packages/browser-harness/src/config.ts"]) {
    expect(affected(ids, [path], true).map(({ taskId }) => taskId), path).toEqual(ids)
  }
}))

it.effect("selects only the consumers of each application and suite configuration", () => Effect.sync(() => {
  const consumers = new Map<string, string[]>()
  const ids = browserSuites().map((suite) => {
    const id = `@easter-review-desk/test-kit#browser:${suite}`
    for (const input of configurationInputs(suite)) {
      const path = input.startsWith(rootPrefix) ? input.slice(rootPrefix.length) : `packages/test-kit/${input}`
      consumers.set(path, [...(consumers.get(path) ?? []), id])
    }
    return id
  })
  // Only the identity test creates a persistent profile with the installation settings.
  consumers.set("packages/browser-harness/config/extension-install.json", ["@easter-review-desk/test-kit#browser:extension-flows"])
  for (const [path, expected] of consumers) {
    expect(affected(ids, [path], true).map(({ taskId }) => taskId), path).toEqual(expected)
  }
}))

it.effect("tracks the mark palette stylesheet in every browser build of the web entry", () => Effect.sync(() => {
  const ids = browserSuites().map((suite) => "@easter-review-desk/test-kit#browser:" + suite)
  const consumers = affected(ids, ["apps/web/src/index.css"], true).map(({ taskId }) => taskId)
  expect(consumers).toContain("@easter-review-desk/test-kit#browser:app-routes")
  expect(affected(ids, ["packages/review-state/src/mark-colors.css"], true).map(({ taskId }) => taskId)).toEqual(consumers)
}))

it.effect("selects the warning policy consumers for an isolated policy edit", () => Effect.sync(() => {
  const policy = "scripts/warnings/vite.mts"
  const buildOptions = "$TURBO_ROOT$/apps/web/src/build-options.ts"
  const registrations = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk/test-kit#browser:")
  const consumers = registrations.map(([suite]) => suite).filter((suite) => importedInputs(suite).includes(buildOptions))
  vi.mocked(affectedTasks).mockImplementation((_root, _base, _head, names, only) => affected(names, [policy], only))
  vi.mocked(taskGraph).mockImplementation((_root, names) =>
    graph(names).map(({ taskId, dependencies }) => ({
      taskId, dependencies: dependencies.filter((id) => id !== "^build"),
    })))
  const plan = browserPlan(root, "base", "head")
  const suites = plan.include.flatMap((group) => group.suites.split(" "))
  expect(suites.sort()).toEqual(consumers.sort())
  expect(suites).toEqual(expect.arrayContaining([
    "app-shell", "arrival-notification", "batch-marking", "batch-results", "html-mark-capture",
  ]))
  expect(suites).not.toContain("ci-browser-smoke")

  const candidates = ["web", "test-kit", "extension"].flatMap((pkg) =>
    ["build", "test", "typecheck", "lint"].map((kind) => `@easter-review-desk/${pkg}#${kind}`))
  const tasks = affected(candidates, [policy], true).map(({ taskId }) => taskId)
  expect(tasks).toEqual(expect.arrayContaining([
    ...["build", "test", "typecheck", "lint"].map((task) => `@easter-review-desk/web#${task}`),
    "@easter-review-desk/test-kit#test",
  ]))
  expect(tasks).not.toContain("@easter-review-desk/extension#build")
}))

it.effect("reports the missing and obsolete paths when a served fixture shot changes", () => Effect.sync(() => {
  const registrations = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk/test-kit#browser:")
  const original = readFileSync(prototypeSnapshot, "utf8")
  const changed = original.replace('"/api/media/picture-15.svg"', '"/api/media/picture-51.svg"')
  expect(changed).not.toBe(original)
  for (const suite of ["app-shell", "image-pair"]) {
    const task = registrations.find(([name]) => name === suite)
    const inputs = inputsFor(JSON.parse(task?.[1] ?? "null"))
    expect(() => { verifyInputs(suite, inputs, changed) }).toThrow(new Error(
      `${suite} inputs: missing [fixtures/prototype/media/picture-51.svg], extra [fixtures/prototype/media/picture-15.svg]`
    ))
  }
}))

it.effect("rejects a missing runtime read and an extra fixture or component", () => Effect.sync(() => {
  const task = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk/test-kit#browser:")
    .find(([suite]) => suite === "app-shell")
  const inputs = inputsFor(JSON.parse(task?.[1] ?? "null"))
  for (const settings of ["$TURBO_ROOT$/apps/web/config.json", "$TURBO_ROOT$/packages/review-state/config.json"]) {
    expect(() => { verifyInputs("app-shell", inputs.filter((input) => input !== settings)) }).toThrow(settings)
  }
  for (const extra of ["config/image-pair.json", "$TURBO_ROOT$/packages/hyper-transport/src/mcp/config/server.ts"]) {
    expect(() => { verifyInputs("app-shell", [...inputs, extra]) }).toThrow(extra)
  }
  const manifestPath = "$TURBO_ROOT$/apps/web/components.json"
  expect(() => { verifyInputs("app-shell", inputs.filter((input) => input !== manifestPath)) }).toThrow(manifestPath)
  expect(() => {
    verifyInputs("app-shell", inputs.map((input) => input.replace("picture-15.svg,", "")))
  }).toThrow("missing [fixtures/prototype/media/picture-15.svg]")
  for (const extra of [
    "fixtures/prototype/media/picture-55.png",
    "fixtures/cart-bundle.ts",
  ]) {
    expect(() => { verifyInputs("app-shell", [...inputs, extra]) }).toThrow(extra)
  }
}))

it.effect.each(["html-capture-errors", "html-mark-capture"])("keeps %s on its capture app, not on the viewer shell", (suite) =>
  Effect.sync(() => {
    const task = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk/test-kit#browser:")
      .find(([name]) => name === suite)
    const inputs = inputsFor(JSON.parse(task?.[1] ?? "null"))
    const components = "$TURBO_ROOT$/apps/web/src/components/"
    const themeProvider = `${components}theme-provider.tsx`
    const inboxFilter = "$TURBO_ROOT$/packages/review-state/src/components/inbox-filter-context.ts"
    const viewer = "browser/html-viewer/{assets.ts,project.ts,samples.ts}"
    expect(inputs).toEqual(expect.arrayContaining([themeProvider, inboxFilter, viewer]))
    const without = (entry: string, replacement: string) =>
      inputs.map((input) => input === entry ? replacement : input)
    for (const provider of [themeProvider, inboxFilter]) {
      expect(() => { verifyInputs(suite, inputs.filter(input => input !== provider)) }).toThrow(new Error(
        `${suite} inputs: missing [${provider}], extra []`
      ))
    }
    for (const helper of ["assets.ts", "project.ts"]) {
      expect(() => { verifyInputs(suite, without(viewer, viewer.replace(`${helper},`, ""))) }).toThrow(new Error(
        `${suite} inputs: missing [browser/html-viewer/${helper}], extra []`
      ))
    }
    for (const extra of [
      `${components}app-header.tsx`, "browser/html-viewer/fixture-source.ts", "browser/html-viewer/serve.ts",
    ]) {
      expect(() => { verifyInputs(suite, [...inputs, extra]) }).toThrow(new Error(`${suite} inputs: missing [], extra [${extra}]`))
    }
  }))

it.effect("forwards the theme suite flags and validates its probe stylesheet", () => Effect.sync(() => {
  const flags = ["--grep", "queue", "--update-snapshots=none"]
  const suite = "theme-screens"
  expect(playwrightArgs("inbox", flags)).toEqual(["browser/inbox/", ...flags])
  expect(playwrightArgs(suite, [])).toEqual(["browser/theme-screens/"])
  expect(playwrightArgs(suite, flags)).toEqual(["browser/theme-screens/", ...flags])
  const task = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk/test-kit#browser:")
    .find(([name]) => name === suite)
  const inputs = inputsFor(JSON.parse(task?.[1] ?? "null"))
  const probe = "fixtures/theme-screens/probe.css"
  expect(() => { verifyInputs(suite, inputs.filter((path) => path !== probe)) }).toThrow(probe)
}))

it.effect("validates every grouped folder and preserves flags in either suite position", () => Effect.sync(() => {
  const flags = ["--grep", "queue", "--trace", "retain-on-failure"]
  for (const [first, next] of [["theme-screens", "review-frame"], ["review-frame", "theme-screens"]] as const) {
    expect(playwrightArgs(first, [`browser/${next}/`, ...flags])).toEqual([
      `browser/${first}/`, `browser/${next}/`, ...flags,
    ])
  }
  expect(() => playwrightArgs("missing-suite", [])).toThrow("no browser suite folder")
  for (const path of ["browser/missing-suite/", "browser/../", "browser/inbox", "browser/theme-screens/", "batch"]) {
    expect(() => playwrightArgs("theme-screens", ["browser/inbox/", path])).toThrow()
  }
}))

it.effect.each(["verified", "standalone"])("mounts executable temporary storage for %s browser runs", (mode) => Effect.sync(() => {
  const image = "sha256:" + "a".repeat(64)
  const target = process.arch === "arm64" ? "linux/arm64" : "linux/amd64"
  const standalone = mode === "standalone"
  spawn.mockImplementation((_command, args) => ({
    status: 0, stdout: args[0] === "image" ? `${image} ${target}` : "",
  }))
  vi.stubEnv("REVIEW_DESK_VERIFIED_INSTALL", standalone ? undefined : target)
  vi.stubEnv("REVIEW_DESK_STANDALONE", standalone ? resolve(root) : undefined)
  try {
    expect(launch(["browser/inbox/"], image)).toBe(0)
    const args = spawn.mock.calls.find(([, command]) => command[0] === "run")?.[1] ?? []
    const options = args.slice(0, args.indexOf(image))
    expect(options.filter((_, index) => options[index - 1] === "--tmpfs")).toEqual(
      standalone ? ["/tmp:exec"] : ["/tmp:exec", "/repo/docs/evidence"],
    )
  } finally {
    vi.unstubAllEnvs()
    spawn.mockReset()
  }
}))

it.effect("checks prepared and supplied image IDs and builds only for standalone launches", () => Effect.sync(() => {
  const id = "sha256:" + "a".repeat(64)
  const target = process.arch === "arm64" ? "linux/arm64" : "linux/amd64"
  let inspected = id + " " + target
  let installs = 0
  const commands: string[][] = []
  spawn.mockImplementation((command, args) => {
    if (command === "bun") installs++
    if (command === "docker") commands.push([...args])
    if (args[0] === "image" && args[1] === "inspect") {
      const owner = args.at(-1)?.split(":")[1]
      return { status: 0, stdout: args[3]?.includes("Labels") ? `${id} ${target} ${owner ?? ""}` : inspected }
    }
    if (args[0] === "buildx" && args[1] === "build") return { status: 0, stdout: id }
    return { status: 0, stdout: args.includes("--filter") && args[0] === "image" ? id : "" }
  })
  const filters = ["browser/inbox/"]
  expect(prepareBrowserImage()).toBe(id)
  vi.stubEnv("REVIEW_DESK_VERIFIED_INSTALL", target)
  try {
    expect(launch(filters, id)).toBe(0)
    expect(installs).toBe(0)
  } finally {
    vi.unstubAllEnvs()
  }
  expect(commands.filter(args => args[0] === "buildx").map(args => args[1])).toEqual(["create", "build", "rm"])
  expect(commands.find(args => args[0] === "run")).toContain(id)
  expect(commands.filter(args => args[0] === "image" && args[1] === "rm")).toHaveLength(0)
  vi.stubEnv("REVIEW_DESK_VERIFIED_INSTALL", undefined)
  try {
    expect(launch(filters)).toBe(0)
    const builds = commands.filter(args => args[0] === "buildx" && args[1] === "build")
    expect(builds).toHaveLength(2)
    const reference = builds[1]?.at(builds[1].indexOf("--tag") + 1)
    expect(reference).toMatch(/^review-desk-test:/)
    expect(commands.at(-1)).toEqual(["image", "rm", "--no-prune", reference])
    expect(installs).toBe(process.platform === "linux" ? 0 : 1)
  } finally {
    vi.unstubAllEnvs()
  }
  for (const wrong of ["linux/386", "windows/amd64"]) {
    inspected = id + " " + wrong
    expect(() => launch(filters, id)).toThrow("mismatch")
  }
  inspected = "sha256:" + "b".repeat(64)
  expect(() => prepareBrowserImage()).toThrow("mismatch")
  expect(() => launch(filters, id)).toThrow("mismatch")
  expect(() => launch(filters, "latest")).toThrow("invalid browser image ID")
  expect(commands.filter(([name]) => name === "run")).toHaveLength(2)
}))

it.effect.each([
  "packages/mark-anchor/src/anchor.ts",
  "packages/mark-anchor/src/mark-anchor.ts",
  "packages/mark-drawing/config.json",
  "packages/mark-drawing/src/config.ts",
  "packages/mark-drawing/src/mark-drawing.ts",
  "packages/mark-drawing/src/palette.ts",
  "packages/mark-drawing/src/presented.ts",
  "packages/mark-target/src/config.ts",
  "packages/mark-target/src/frame-marks.ts",
  "packages/mark-target/src/mark-target.ts",
  "packages/mark-target/src/page-marks.ts",
  "packages/mark-engine/test/html-anchor/page.html",
  "packages/mark-engine/test/html-anchor/serve.ts",
])(
  "selects exactly the marking consumers for an isolated edit to %s",
  (path) => Effect.sync(() => {
    const registrations = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk/test-kit#browser:")
    const prefix = "@easter-review-desk/test-kit#browser:"
    const consumers = registrations.map(([suite]) => suite)
      .filter((suite) => importedInputs(suite).includes(rootPrefix + path))
    const selected = affected(registrations.map(([suite]) => prefix + suite), [path], true)
    expect(selected.map(({ taskId }) => taskId.slice(prefix.length)).sort()).toEqual(consumers.sort())
    if (path.includes("/test/"))
      expect(consumers).toEqual(["extension-flows", "html-anchor", "html-capture-errors", "html-mark-capture"])
    else if (path.endsWith("/frame-marks.ts")) {
      expect(consumers).toEqual(expect.arrayContaining(["extension-flows", "html-anchor", "html-mark-capture"]))
      expect(consumers).not.toContain("live-page-marks")
    } else {
      expect(consumers).toEqual(expect.arrayContaining(["extension-flows", "html-anchor", "html-mark-capture", "live-page-marks"]))
    }
  }),
)

it.effect("follows relative CSS imports, plugins and url() references but not installed packages", () => Effect.sync(() => {
  const sheet = [
    '@source "../ui/*.tsx"; @import "./icons.css"; /* skip @import "./not-imported.css"; */',
    'button::before { content: "url(example.svg)" }',
    '@import "tailwindcss";', '@import "./tokens.css";', "@import '../shared.css' layer(base);",
    '@plugin "./marks-plugin.ts";', '@plugin "@easter-review-desk/theme-registry/config";', '@plugin "@tailwindcss/typography";',
    "@import url('assets/fonts.css');", "src: url(./font.woff2) format('woff2'), url(\"./font.woff2\");",
    'background: url("data:image/svg+xml;base64,AA"), url(https://cdn.example/x.png), url(/public.svg), url(#mask);',
    'mask: url("./shape.svg?inline#part");',
    '@import "index.css"; background: url("icons(2).svg");',
  ].join("\n")
  expect(styleReferences("packages/theme-styles/src/base.css", sheet)).toEqual([
    "packages/theme-styles/src/icons.css", "packages/theme-styles/src/tokens.css", "packages/theme-styles/shared.css", "packages/theme-styles/src/marks-plugin.ts",
    "packages/theme-registry/src/config.ts", "packages/theme-styles/src/assets/fonts.css", "packages/theme-styles/src/font.woff2",
    "packages/theme-styles/src/shape.svg", "packages/theme-styles/src/index.css", "packages/theme-styles/src/icons(2).svg",
  ])
  expect(styleReferences("apps/web/src/index.css", '@import "tw-animate-css";\n@import "shadcn/tailwind.css";')).toEqual([])
}))

it.effect("reads the generated theme list as the registry and every registered theme file", () => Effect.sync(() => {
  const files = themeConfig.themes.map(({ file }) => "packages/theme-styles/" + file)
  expect(files).toHaveLength(themeConfig.themes.length)
  for (const quote of ['"', "'"]) {
    const sheet = `@import ${quote}@easter-review-desk/theme-styles/themes.css${quote};`
    expect(styleReferences("apps/web/src/index.css", sheet)).toEqual(["packages/theme-registry/config.json", ...files])
  }
}))

// The suites that pin today's look select the EggProject theme through pinned-theme.ts. The others render no product page
// or record nothing of its look, and #533 lists the reason for each.
const pinnedSuites = [
  "app-routes", "app-shell", "arrival-notification", "assembled-mcp", "auth-flows", "batch-editor", "batch-marking",
  "batch-results", "command-palette", "decision-history", "decision-panel", "docker-deploy", "extension-flows", "frame-messages",
  "html-capture-errors", "html-mark-capture", "html-variants", "html-viewer", "i18n-screens", "image-marks", "image-pair",
  "image-variants", "inbox", "live-page-marks", "live-page-submit", "live-state",
  "review-changes", "review-flows", "review-frame", "review-send", "server-mark-reload", "server-restart", "session-announcement",
  "submission-storage", "submission-tools", "submissions", "text-diff", "theme-screens", "video-marks",
]

it.effect.each([
  "packages/theme-registry/config.json", "packages/theme-registry/src/config.ts", "packages/browser-harness/src/browser/theme.ts",
  "packages/browser-harness/src/browser/pinned-theme.ts",
])(
  "selects exactly the theme consumers for an isolated edit to %s",
  (path) => Effect.sync(() => {
    const registrations = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk/test-kit#browser:")
    const prefix = "@easter-review-desk/test-kit#browser:"
    const input = path.startsWith("packages/test-kit/") ? path.slice("packages/test-kit/".length) : rootPrefix + path
    const consumers = registrations.map(([suite]) => suite).filter((suite) => importedInputs(suite).includes(input))
    const selected = affected(registrations.map(([suite]) => prefix + suite), [path], true)
    expect(selected.map(({ taskId }) => taskId.slice(prefix.length)).sort()).toEqual(consumers.sort())
    // The capture suite builds the extension but never pins a visual theme.
    const expected = path.startsWith("packages/theme-registry/") ? [...pinnedSuites, "extension-capture"].sort() : pinnedSuites
    expect(consumers.sort()).toEqual(expected)
  }),
)

interface TaskSettings {
  readonly inputs?: readonly string[]
  readonly outputs?: readonly string[]
  readonly dependsOn?: readonly string[]
}

const extensionPackages = ["chrome-integration", "extension-sign-in", "page-capture", "tab-drafts"]
const screenNames = ["mark-card", "options", "panel", "submit-feedback", "target-select"]
const markingPackages = ["mark-anchor", "mark-drawing", "mark-target"]
const serverPackages = ["storage", "identity", "submission-access", "event-delivery", "review-operations"]
const contractPackages = ["domain-schemas", "http-contract", "frame-messages", "extension-messages", "mcp-contract"]

it.effect("tracks the shared controls fixture in the web tests and both client checks", () => Effect.sync(() => {
  const readers = [
    "@easter-review-desk/web#test", "@easter-review-desk/web#typecheck", "@easter-review-desk/web#lint",
    "@easter-review-desk/extension#typecheck", "@easter-review-desk/extension#lint",
  ]
  const fixture = "packages/test-fixtures/src/browser/controls.ts"
  expect(affected(readers, [fixture], true).map(({ taskId }) => taskId)).toEqual(readers)
}))

it.effect("tracks the browser account type and its export map in both deployment checks", () => Effect.sync(() => {
  const checks = ["@easter-review-desk/deploy#lint", "@easter-review-desk/deploy#typecheck"]
  const readers = (file: string) => affected(checks, [file], true).map(({ taskId }) => taskId)
  expect(readers("packages/test-fixtures/src/server/auth/browser-user.ts")).toEqual(checks)
  expect(readers("packages/test-fixtures/package.json")).toEqual(checks)
  expect(readers("packages/test-fixtures/src/server/runtime/live-submit.ts")).toEqual([])
}))

it.effect.each(["events", "submissions", "tasks"])(
  "includes the %s contract sample in the server test cache key",
  group => Effect.sync(() => {
    const taskId = "@easter-review-desk/server#test"
    const task = { taskId, directory: "apps/server", dependencies: [], inputs: {}, cache: {} }
    const file = `packages/contract/test/http/${group}/samples.json`
    expect(statSync(join(root, file)).isFile()).toBe(true)
    const current = { tasks: { [taskId]: taskGraphSettings.tasks[taskId] } }
    expect(undeclaredFiles(current, [task], task, [file]), taskId).toEqual([])
  }),
)

const sharedControls = workspaceManifest.workspaces
  .filter(path => path.startsWith("packages/ui-") || path.startsWith("packages/screen-"))
  .map(directory => ({
    directory,
    name: directory.slice("packages/".length),
    entry: directory.replace(/^packages\/(?:ui|screen)-/, ""),
  }))

it.effect("invalidates the web tests for the shared controls stylesheet and each control source", () => Effect.sync(() => {
  const tests = ["@easter-review-desk/web#test"]
  const sources = [
    "packages/test-fixtures/src/browser/controls.css",
    ...sharedControls.flatMap(({ directory, entry }) => ["ts", "css"].map(extension => directory + "/src/" + entry + "." + extension)),
  ]
  for (const file of sources) {
    expect(affected(tests, [file], true).map(task => task.taskId), file).toEqual(tests)
  }
}))

const sampleTasks = [
  ...serverPackages.map(name => {
    const entry = name === "submission-access" ? "targets" : name
    return { directory: "packages/" + name, kind: "test", paths: ["test/" + entry + ".test.ts", "src/" + entry + ".ts"],
      outputs: [".turbo/vitest-report*.json"] }
  }),
  { directory: "packages/deployment-settings", kind: "test",
    paths: ["test/deployment-settings.test.ts", "src/deployment-settings.ts", "src/cli.ts", "src/terminal/prompt-layer.ts",
      "src/locales/messages.json", "src/cli/catalog.json"],
    outputs: [".turbo/vitest-report*.json"] },
  { directory: "packages/image-build", kind: "test", paths: ["test/image-build.test.ts", "src/image-build.ts", "src/package/images.ts"],
    outputs: [".turbo/vitest-report*.json"] },
  { directory: "packages/upgrade-checks", kind: "test", paths: ["test/upgrade-checks.test.ts", "src/upgrade-checks.ts", "src/deploy/check.ts"],
    outputs: [".turbo/vitest-report*.json"] },
  ...screenNames.map(name => ({
    directory: "packages/extension-" + name, kind: "test",
    paths: ["test/" + name + ".test.ts", "src/" + name + ".ts", "src/" + name + ".css"],
    outputs: [".turbo/vitest-report*.json"],
  })),
  ...sharedControls.map(({ directory, entry }) => ({
    directory, kind: "test", paths: ["test/" + entry + ".test.ts", "src/" + entry + ".ts", "src/" + entry + ".css"],
    outputs: [".turbo/vitest-report*.json"]
  })),
  ...[...contractPackages, ...markingPackages, ...extensionPackages, "theme-registry", "theme-styles", "theme-boot", "theme-preferences", "desk-navigation", "review-state", "translations", "catalogue-checks", "browser-harness", "browser-inputs", "test-fixtures"].map(name => ({
    directory: "packages/" + name, kind: "test", paths: ["test/" + name + ".test.ts", "src/" + name + ".ts"],
    outputs: [".turbo/vitest-report*.json"],
  })),
  { directory: "packages/translation-catalogues", kind: "test",
    paths: ["test/translation-catalogues.test.ts", "src/translation-catalogues.ts", "src/locales/hu/common.json"],
    outputs: [".turbo/vitest-report*.json"] },
  { directory: "packages/theme", kind: "test", paths: ["test/themes-file.test.ts", "test/plugin.test.ts"],
    outputs: [".turbo/vitest-report*.json"] },
  { directory: "packages/i18n", kind: "test", paths: ["test/catalogue.test.ts", "src/runtime.ts", "src/react.ts", "config.json"],
    outputs: [".turbo/vitest-report*.json"] },
  { directory: "apps/web", kind: "build", paths: ["src/main.tsx", "index.html", "vite.config.ts"],
    outputs: ["dist/**", "test/dist/**"] },
  { directory: "apps/extension", kind: "build", paths: ["src/entrypoints/background.ts"],
    outputs: [".output/chrome-mv3/**"] },
]

it.effect.each(sampleTasks)("checks source, reports and prerequisites for $directory", ({ directory, kind, paths, outputs }) =>
  Effect.sync(() => {
    const taskId = "@easter-review-desk/" + basename(directory) + "#" + kind
    const tasks: Record<string, TaskSettings> = taskGraphSettings.tasks
    const definition = tasks[taskId]
    if (!definition) throw new Error("Missing task " + taskId)
    const files = paths.map(path => join(directory, path))
    for (const file of files) expect(statSync(join(root, file)).isFile(), file).toBe(true)
    const task = { taskId, directory, dependencies: [], inputs: {}, cache: {} }
    function verifyTask(settings: TaskSettings) {
      const current = { tasks: { [taskId]: settings } }
      const missing = undeclaredFiles(current, [task], task, files)
      if (missing.length) throw new Error(taskId + " missing input " + missing.join(" "))
      for (const output of outputs) {
        if (!settings.outputs?.includes(output)) throw new Error(taskId + " missing output " + output)
      }
      if (!settings.dependsOn?.includes("^build")) throw new Error(taskId + " missing dependency ^build")
    }
    verifyTask(definition)
    for (const path of paths) {
      const inputs = [...definition.inputs ?? [], "!" + path]
      expect(() => { verifyTask({ ...definition, inputs }) }).toThrow(taskId + " missing input " + join(directory, path))
    }
    for (const output of outputs) {
      const remaining = definition.outputs?.filter(value => value !== output) ?? []
      expect(() => { verifyTask({ ...definition, outputs: remaining }) }).toThrow(taskId + " missing output " + output)
    }
    expect(() => { verifyTask({ ...definition, dependsOn: [] }) }).toThrow(taskId + " missing dependency ^build")
  }))

it.effect("ships registered build sources and the production server's workspace files", () => Effect.sync(() => {
  const file = join(root, "apps/deploy/docker/Dockerfile")
  const included = readFileSync(file + ".dockerignore", "utf8").split("\n")
  const instructions = readFileSync(file, "utf8").split("\n")
  const packages = [...contractPackages, ...markingPackages].map(name => "packages/" + name)
  for (const path of ["bun.lock", "package.json", "tsconfig.base.json", "apps/web/**", "apps/server/**",
    "packages/translation-catalogues/**", "packages/translations/**", "packages/catalogue-checks/package.json",
    "packages/desk-navigation/**", "packages/review-state/**", "packages/i18n/**", "packages/theme/**",
    "packages/theme-registry/**", "packages/theme-styles/**", "packages/theme-boot/**", "packages/theme-preferences/**",
    ...sharedControls.map(({ directory }) => directory + "/**"),
    "packages/contract/package.json", "packages/contract/openapi.json",
    "packages/mark-engine/package.json", ...packages.map(directory => directory + "/**")]) {
    expect(included).toContain("!" + path)
  }
  for (const name of ["deployment-settings", "image-build", "upgrade-checks", "test-kit",
    "browser-harness", "browser-inputs", "test-fixtures", "planner-tests"]) {
    const directory = "packages/" + name
    expect(included.filter(line => line.startsWith("!" + directory + "/"))).toEqual(["!" + directory + "/package.json"])
    expect(instructions.filter(line => line.includes("/src/" + directory + "/"))).toEqual([])
  }
  expect(instructions).toContain("COPY --from=build /src/apps/web/dist ./apps/web/dist")
  expect(instructions).toContain("COPY --from=build /src/packages/hyper-transport/dist/html ./packages/hyper-transport/dist/html")
  expect(instructions.filter(line => line.includes("/src/packages/contract/"))).toEqual([
    "COPY --from=deps /src/packages/contract/openapi.json ./packages/contract/openapi.json",
  ])
  for (const name of ["desk-navigation", "review-state", "theme", "theme-styles", "theme-boot", "theme-preferences", ...sharedControls.map(({ name }) => name)]) {
    expect(instructions.some(line => line.includes("/src/packages/" + name + "/"))).toBe(false)
  }
  expect(instructions.some(line => line.includes("/src/packages/mark-engine/"))).toBe(false)
  const configured = ["apps/server", "packages/theme-registry", "packages/mark-drawing", "packages/domain-schemas"]
  for (const directory of new Set([...configured, ...packages])) {
    for (const folder of ["src", "node_modules"]) {
      expect(instructions).toContain(`COPY --from=deps /src/${directory}/${folder} ./${directory}/${folder}`)
    }
    const manifestCopy = instructions.find(line => line.startsWith("COPY --from=deps /src/" + directory + "/package.json "))
    if (configured.includes(directory)) expect(manifestCopy).toContain("/src/" + directory + "/config.json ")
    expect(manifestCopy?.endsWith(" ./" + directory + "/")).toBe(true)
  }
}))

it.effect("includes only the extension sources the web build consumes and keeps them outside the server image", () => Effect.sync(() => {
  const file = join(root, "apps/deploy/docker/Dockerfile")
  const included = readFileSync(file + ".dockerignore", "utf8").split("\n")
  const instructions = readFileSync(file, "utf8").split("\n")
  for (const name of [...extensionPackages, ...screenNames.map(screen => "extension-" + screen)]) {
    const directory = "packages/" + name
    expect(included.filter(line => line.startsWith("!" + directory + "/"))).toEqual([
      "!" + directory + (name === "page-capture" ? "/**" : "/package.json"),
    ])
    expect(instructions.some(line => line.includes("/src/" + directory + "/"))).toBe(false)
  }
}))

it.effect.each(serverPackages)("ships the %s server package and its runtime dependencies", (name) => Effect.sync(() => {
  const file = join(root, "apps/deploy/docker/Dockerfile")
  const included = readFileSync(file + ".dockerignore", "utf8").split("\n")
  const instructions = readFileSync(file, "utf8").split("\n")
  const folder = "packages/" + name
  expect(included).toContain("!" + folder + "/**")
  expect(instructions.filter(line => line.includes("/src/" + folder + "/"))).toEqual([
    `COPY --from=deps /src/${folder}/node_modules ./${folder}/node_modules`,
    `COPY --from=deps /src/${folder}/package.json ./${folder}/`,
    `COPY --from=deps /src/${folder}/src ./${folder}/src`,
  ])
}))
