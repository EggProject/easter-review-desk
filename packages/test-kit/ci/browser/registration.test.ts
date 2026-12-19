import { globSync, readFileSync, statSync } from "node:fs"
import { join, matchesGlob } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import ts from "typescript"
import { vi } from "vitest"
import { browserPlan } from "../../../../_github/scripts/affected/browser-plan.ts"
import { affectedTasks, taskGraph } from "../../../../_github/scripts/affected/turbo-tasks.ts"
import { affected, graph } from "./mock-tasks.ts"
import { launch, playwrightArgs, prepareBrowserImage } from "../../../../scripts/browser/index.ts"
import { importedInputs } from "./inputs.ts"
import { browserSuites } from "./suites.ts"

const spawn = vi.hoisted(() => vi.fn<(command: string, args: string[]) => { status: number, stdout: string }>())
vi.mock("node:child_process", () => ({ spawnSync: spawn }))
vi.mock(import("../../../../_github/scripts/affected/git-range.mts"))
vi.mock(import("../../../../_github/scripts/affected/turbo-tasks.ts"))

const config = new URL("../../../../turbo.json", import.meta.url)
const manifest = new URL("../../package.json", import.meta.url)
const prototypeSnapshot = new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
const root = fileURLToPath(new URL("../../../../", import.meta.url))
const kit = fileURLToPath(new URL("../../", import.meta.url))
const rootPrefix = "$TURBO_ROOT$/"

// These entry points reach storage, stdio, web settings and the installed extension.
// Comparing generated UI sources alone (live-page-marks) does not run the web app.
const applications = [
  { app: "server", sources: ["storage/store.ts"] },
  { app: "mcp", sources: ["config/server.ts"] },
  { app: "web", sources: ["lib/review-logic.ts", "lib/mark-colors.ts"] },
  { app: "extension", sources: ["config/server-address.ts"] },
]

const suiteConfigs = new Set([
  "app-routes", "app-shell", "arrival-notification", "assembled-mcp",
  "batch-editor", "batch-marking", "batch-results", "batch-storage",
  "chrome-driver", "ci-browser-smoke", "command-palette", "decision-history",
  "decision-panel", "extension-capture", "frame-messages", "html-anchor",
  "html-capture-errors", "html-mark-capture", "html-serving", "html-variants",
  "html-viewer", "image-crops", "image-marks", "image-pair",
  "image-variants", "inbox", "intake-observation", "lifecycle-observation",
  "live-page-marks", "live-page-submit", "live-state", "mark-storage",
  "media-http", "prototype-parity", "query-observation", "review-changes",
  "review-frame", "review-send", "server-restart", "session-announcement",
  "sse-reconnect", "submission-tools", "submissions", "text-diff",
  "video-marks",
])

function discoverConfiguration(suite: string): string[] {
  const files = importedInputs(suite)
  return [
    "config/shared.json",
    "src/config.ts",
    ...(suiteConfigs.has(suite) ? [`config/${suite}.json`] : []),
    ...applications.flatMap(({ app, sources }) => {
      const base = `${rootPrefix}apps/${app}/`
      if (!sources.some((file) => files.includes(`${base}src/${file}`))) return []
      const decoder = app === "extension" ? "src/config/settings.ts" : "src/config.ts"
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
    "$TURBO_ROOT$/scripts/browser/**",
    "$TURBO_ROOT$/_github/workflows/ci.yml",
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

function verify(tasks: string, scripts: string): void {
  const suites = browserSuites()
  const registrations = browserEntries(tasks, "tasks", "@easter-review-desk-mcp/test-kit#browser:")
  const commands = browserEntries(scripts, "scripts", "browser:")
  expect(registrations.map(([suite]) => suite).sort()).toEqual(suites)
  expect(commands.map(([suite]) => suite).sort()).toEqual(suites)

  for (const suite of suites) {
    const task = registrations.find(([name]) => name === suite)?.[1]
    const script = commands.find(([name]) => name === suite)?.[1]
    const definition: unknown = JSON.parse(task ?? "null")
    const inputs: unknown = expect.arrayContaining(sharedInputs(suite))
    expect(definition).toMatchObject({ cache: false, inputs })
    expect(script).toBe(JSON.stringify(`bun --cwd ../.. run browser ${suite} --update-snapshots=none`))
  }
}

it.effect("registers exactly one uncached task and script for each Playwright suite", () => Effect.sync(() => {
  verify(readFileSync(config, "utf8"), readFileSync(manifest, "utf8"))
  expect(browserSuites()).toContain("prototype-parity")
  expect(browserSuites()).toContain("ci-browser-smoke")
  expect(browserSuites()).not.toContain("extension-install")
}))

it.effect("detects missing, duplicate and orphan registrations and missing inputs", () => Effect.sync(() => {
  const tasks = readFileSync(config, "utf8")
  const scripts = readFileSync(manifest, "utf8")
  const first = '"@easter-review-desk-mcp/test-kit#browser:image-pair":'
  expect(() => { verify(tasks.replace(first, '"unregistered":'), scripts) }).toThrow()
  expect(() => { verify(tasks, scripts.replace('"browser:image-pair":', '"unregistered":')) }).toThrow()
  expect(() => { verify(tasks.replace(first, `${first} {}, ${first}`), scripts) }).toThrow()
  expect(() => { verify(tasks.replace(first, `"browser:orphan": {}, ${first}`), scripts) }).toThrow()
  expect(() => { verify(tasks.replace(first, '"@easter-review-desk-mcp/test-kit#browser:orphan":'), scripts) }).toThrow()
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
  const missing = [...expected].filter((file) => !inputs.some((input) => matchesGlob(file, input)))
  const extra = inputs.filter((input) => !shared.includes(input)).flatMap((input) => {
    if (/[*?\[]/.test(input)) return [input]
    const fromRoot = input.startsWith(rootPrefix)
    const cwd = fromRoot ? root : kit
    const files = globSync(fromRoot ? input.slice(rootPrefix.length) : input, { cwd })
      .filter((file) => statSync(join(cwd, file)).isFile())
      .map((file) => fromRoot ? rootPrefix + file : file)
    return files.length === 0 ? [input] : files.filter((file) =>
      !expected.has(file) && !shared.some((pattern) => matchesGlob(file, pattern)))
  }).sort()
  if (missing.length > 0 || extra.length > 0) {
    throw new Error(`${suite} inputs: missing [${missing.join(", ")}], extra [${extra.join(", ")}]`)
  }
}

it.effect("declares exactly the transitive inputs of every suite", () => Effect.sync(() => {
  const configText = readFileSync(config, "utf8")
  const registrations = browserEntries(configText, "tasks", "@easter-review-desk-mcp/test-kit#browser:")
  expect(registrations).toHaveLength(49)
  for (const [suite, definition] of registrations) {
    verifyInputs(suite, inputsFor(JSON.parse(definition)))
  }
}))

it.effect("selects every browser task for either shared configuration path alone", () => Effect.sync(() => {
  const ids = browserSuites().map((suite) => `@easter-review-desk-mcp/test-kit#browser:${suite}`)
  for (const path of ["packages/test-kit/config/shared.json", "packages/test-kit/src/config.ts"]) {
    expect(affected(ids, [path], true).map(({ taskId }) => taskId), path).toEqual(ids)
  }
}))

it.effect("selects only the consumers of each application and suite configuration", () => Effect.sync(() => {
  const consumers = new Map<string, string[]>()
  const ids = browserSuites().map((suite) => {
    const id = `@easter-review-desk-mcp/test-kit#browser:${suite}`
    for (const input of configurationInputs(suite)) {
      const path = input.startsWith(rootPrefix) ? input.slice(rootPrefix.length) : `packages/test-kit/${input}`
      consumers.set(path, [...(consumers.get(path) ?? []), id])
    }
    return id
  })
  consumers.set("packages/test-kit/config/extension-install.json", [])
  for (const [path, expected] of consumers) {
    expect(affected(ids, [path], true).map(({ taskId }) => taskId), path).toEqual(expected)
  }
}))

it.effect("selects the warning policy consumers for an isolated policy edit", () => Effect.sync(() => {
  const policy = "scripts/warnings/vite.mts"
  const buildOptions = "$TURBO_ROOT$/apps/web/src/build-options.ts"
  const registrations = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk-mcp/test-kit#browser:")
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
    ["build", "test", "typecheck", "lint"].map((kind) => `@easter-review-desk-mcp/${pkg}#${kind}`))
  const tasks = affected(candidates, [policy], true).map(({ taskId }) => taskId)
  expect(tasks).toEqual(expect.arrayContaining([
    ...["build", "test", "typecheck", "lint"].map((task) => `@easter-review-desk-mcp/web#${task}`),
    "@easter-review-desk-mcp/test-kit#test",
  ]))
  expect(tasks).not.toContain("@easter-review-desk-mcp/extension#build")
}))

it.effect("reports the missing and obsolete paths when a served fixture shot changes", () => Effect.sync(() => {
  const registrations = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk-mcp/test-kit#browser:")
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
  const task = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk-mcp/test-kit#browser:")
    .find(([suite]) => suite === "app-shell")
  const inputs = inputsFor(JSON.parse(task?.[1] ?? "null"))
  const webConfig = "$TURBO_ROOT$/apps/web/config.json"
  expect(() => { verifyInputs("app-shell", inputs.filter((input) => input !== webConfig)) }).toThrow(webConfig)
  for (const extra of ["config/image-pair.json", "$TURBO_ROOT$/apps/mcp/src/config.ts"]) {
    expect(() => { verifyInputs("app-shell", [...inputs, extra]) }).toThrow(extra)
  }
  const manifestPath = "$TURBO_ROOT$/apps/web/components.json"
  expect(() => { verifyInputs("app-shell", inputs.filter((input) => input !== manifestPath)) }).toThrow(manifestPath)
  expect(() => {
    verifyInputs("app-shell", inputs.map((input) => input.replace("picture-15.svg,", "")))
  }).toThrow("missing [fixtures/prototype/media/picture-15.svg]")
  for (const extra of [
    "fixtures/prototype/media/picture-55.png",
    "$TURBO_ROOT$/docs/prototype/src/components/ui/checkbox.tsx",
  ]) {
    expect(() => { verifyInputs("app-shell", [...inputs, extra]) }).toThrow(extra)
  }
}))

it.effect.each(["html-capture-errors", "html-mark-capture"])("keeps %s on its capture app, not on the viewer shell", (suite) =>
  Effect.sync(() => {
    const task = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk-mcp/test-kit#browser:")
      .find(([name]) => name === suite)
    const inputs = inputsFor(JSON.parse(task?.[1] ?? "null"))
    const components = "$TURBO_ROOT$/apps/web/src/components/"
    const providers = `${components}{inbox-filter-context.tsx,theme-provider.tsx}`
    const viewer = "browser/html-viewer/{assets.ts,project.ts,samples.ts}"
    expect(inputs).toEqual(expect.arrayContaining([providers, viewer]))
    const without = (entry: string, replacement: string) =>
      inputs.map((input) => input === entry ? replacement : input)
    expect(() => { verifyInputs(suite, without(providers, `${components}inbox-filter-context.tsx`)) }).toThrow(new Error(
      `${suite} inputs: missing [${components}theme-provider.tsx], extra []`
    ))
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

it.effect("restricts parity to one branch and forwards Playwright flags", () => Effect.sync(() => {
  const flags = ["--grep", "queue", "--update-snapshots=none"]
  const suite = "prototype-parity"
  expect(playwrightArgs("inbox", flags)).toEqual(["browser/inbox/", ...flags])
  expect(playwrightArgs(suite, [])).toEqual(["browser/prototype-parity/"])
  expect(playwrightArgs(suite, flags)).toEqual(["browser/prototype-parity/", ...flags])
  for (const branch of ["shell-navigation", "ordinary-viewers", "batch", "html-extension"]) {
    expect(playwrightArgs(suite, [branch, ...flags])).toEqual([`browser/prototype-parity/${branch}/`, ...flags])
  }
  for (const args of [["other"], ["../batch"], ["batch", "html-extension"]]) {
    expect(() => playwrightArgs(suite, args)).toThrow("Expected one prototype-parity branch")
  }
}))

it.effect("requires the executable prototype for parity", () => Effect.sync(() => {
  const task = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk-mcp/test-kit#browser:")
    .find(([suite]) => suite === "prototype-parity")
  const inputs = inputsFor(JSON.parse(task?.[1] ?? "null"))
  const prototype = "$TURBO_ROOT$/docs/artifact/site/proto/index.html"
  expect(() => { verifyInputs("prototype-parity", inputs.filter((path) => path !== prototype)) }).toThrow(prototype)
}))

it.effect("validates every grouped folder and preserves flags in either parity position", () => Effect.sync(() => {
  const flags = ["--grep", "queue", "--trace", "retain-on-failure"]
  for (const [first, next] of [["prototype-parity", "review-frame"], ["review-frame", "prototype-parity"]] as const) {
    expect(playwrightArgs(first, [`browser/${next}/`, ...flags])).toEqual([
      `browser/${first}/`, `browser/${next}/`, ...flags,
    ])
  }
  expect(() => playwrightArgs("missing-suite", [])).toThrow("no browser suite folder")
  for (const path of ["browser/missing-suite/", "browser/../", "browser/inbox", "browser/prototype-parity/", "batch"]) {
    expect(() => playwrightArgs("prototype-parity", ["browser/inbox/", path])).toThrow()
  }
}))

it.effect("only forwards a complete remote selection to standalone tailnet-access", () => Effect.sync(() => {
  const id = "sha256:" + "a".repeat(64)
  const target = process.arch === "arm64" ? "linux/arm64" : "linux/amd64"
  const suite = "browser/tailnet-access/"
  let args: string[] = []
  spawn.mockImplementation((_command, command) => {
    if (command[0] === "run") args = command
    return { status: command[0] === "run" ? 7 : 0, stdout: command[0] === "build" ? id : id + " " + target }
  })
  try {
    vi.stubEnv("CI", undefined)
    vi.stubEnv("RD_HOST", undefined)
    vi.stubEnv("RD_RUN", undefined)
    expect(launch([suite])).toBe(7)
    expect(args).toContain("desk.test:127.0.0.1")
    vi.stubEnv("RD_RUN", "cart-1")
    expect(() => launch([suite])).toThrow("RD_HOST")
    vi.stubEnv("RD_HOST", "desk.example")
    vi.stubEnv("RD_RUN", undefined)
    expect(() => launch([suite])).toThrow("RD_RUN")
    vi.stubEnv("RD_RUN", "../cart")
    expect(() => launch([suite])).toThrow("RD_RUN")
    vi.stubEnv("RD_RUN", "cart-1")
    vi.stubEnv("RD_HOST", "https://desk.example")
    expect(() => launch([suite])).toThrow("RD_HOST")
    vi.stubEnv("RD_HOST", "desk.example")
    spawn.mockClear()
    for (const flags of [["--retries=1"], ["--repeat-each=2"], ["--trace=on"], ["--grep", "cart"],
      ["--workers", "2"], ["cart"], ["--", "browser/inbox/"]]) {
      expect(() => launch([suite, ...flags])).toThrow("Unsupported remote")
    }
    expect(() => launch([suite], id)).toThrow("Unsupported remote")
    expect(spawn).not.toHaveBeenCalled()
    expect(launch([suite, "--update-snapshots=none"])).toBe(7)
    expect(args).toEqual(expect.arrayContaining(["RD_HOST", "RD_RUN"]))
    expect(args).not.toContain("desk.example")
    for (const filters of [[suite, "browser/inbox/"], ["browser/inbox/", suite], ["browser/inbox/"], [suite]]) {
      if (filters.length === 1 && filters[0] === suite) vi.stubEnv("CI", "true")
      expect(launch(filters)).toBe(7)
      expect(args.join(" ")).not.toMatch(/RD_HOST|RD_RUN/)
    }
  } finally {
    vi.unstubAllEnvs()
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
    return { status: 0, stdout: args[0] === "build" ? id : inspected }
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
  expect(commands.map(([name]) => name)).toEqual(["build", "image", "image", "run"])
  expect(commands.at(-1)).toContain(id)
  expect(launch(filters)).toBe(0)
  expect(commands.slice(-3).map(([name]) => name)).toEqual(["build", "image", "run"])
  expect(installs).toBe(process.platform === "linux" ? 0 : 1)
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
  "packages/mark-engine/config.json",
  "packages/mark-engine/src/config.ts",
  "packages/mark-engine/test/html-anchor/page.html",
  "packages/mark-engine/test/html-anchor/serve.ts",
])(
  "selects exactly the marking consumers for an isolated edit to %s",
  (path) => Effect.sync(() => {
    const registrations = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk-mcp/test-kit#browser:")
    const prefix = "@easter-review-desk-mcp/test-kit#browser:"
    const consumers = registrations.map(([suite]) => suite)
      .filter((suite) => importedInputs(suite).includes(rootPrefix + path))
    const selected = affected(registrations.map(([suite]) => prefix + suite), [path], true)
    expect(selected.map(({ taskId }) => taskId.slice(prefix.length)).sort()).toEqual(consumers.sort())
    if (path.includes("/test/"))
      expect(consumers).toEqual(["html-anchor", "html-capture-errors", "html-mark-capture", "prototype-parity"])
    else
      expect(consumers).toEqual(expect.arrayContaining(["html-anchor", "html-mark-capture", "live-page-marks"]))
  }),
)
