import { globSync, readFileSync, statSync } from "node:fs"
import { join, matchesGlob } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import ts from "typescript"
import { run, select, turboBin, withFixtureEffect } from "../affected/fixture.ts"
import { playwrightArgs } from "../../../../scripts/browser/index.ts"
import { importedInputs } from "./inputs.ts"
import { browserSuites } from "./suites.ts"

const config = new URL("../../../../turbo.json", import.meta.url)
const manifest = new URL("../../package.json", import.meta.url)
const prototypeSnapshot = new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
const root = fileURLToPath(new URL("../../../../", import.meta.url))
const kit = fileURLToPath(new URL("../../", import.meta.url))
const rootPrefix = "$TURBO_ROOT$/"

function sharedInputs(suite: string): string[] {
  return [
    `browser/${suite}/**`,
    `goldens/${suite}/**`,
    "playwright.config.ts",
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
  expect(registrations).toHaveLength(52)
  for (const [suite, definition] of registrations) {
    verifyInputs(suite, inputsFor(JSON.parse(definition)))
  }
}))

it.effect("selects the warning policy consumers for an isolated policy edit", () => withFixtureEffect((fixture) => {
  const policy = "scripts/warnings/vite.mts"
  const buildOptions = "$TURBO_ROOT$/apps/web/src/build-options.ts"
  const registrations = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk-mcp/test-kit#browser:")
  const consumers = registrations.map(([suite]) => suite).filter((suite) => importedInputs(suite).includes(buildOptions))
  const base = fixture.head
  fixture.write(policy, "export {}\n")
  const head = fixture.commit("change shared build policy")
  const plan = run("bun", [join(root, "_github/scripts/affected/browser-plan.ts"), base, head], fixture.root, {
    ...process.env, TURBO_BIN: turboBin,
  })
  expect(plan.status, plan.stderr).toBe(0)
  const suites = Array.from(plan.stdout.matchAll(/"suites":"([^"]+)"/g)).flatMap((match) => match[1]?.split(" ") ?? [])
  expect(suites.sort()).toEqual(consumers.sort())
  expect(suites).toEqual(expect.arrayContaining([
    "app-shell", "arrival-notification", "batch-marking", "batch-results", "html-mark-capture",
  ]))
  expect(suites).not.toContain("ci-browser-smoke")

  const selection = select(fixture.root, [base, head])
  expect(selection.status, selection.stderr).toBe(0)
  expect(selection.tasks).toEqual(expect.arrayContaining([
    ...["build", "test", "typecheck", "lint"].map((task) => `@easter-review-desk-mcp/web#${task}`),
    "@easter-review-desk-mcp/test-kit#test",
  ]))
  expect(selection.tasks).not.toContain("@easter-review-desk-mcp/extension#build")
}))

it.effect("reports the missing and obsolete paths when a served fixture shot changes", () => Effect.sync(() => {
  const registrations = browserEntries(readFileSync(config, "utf8"), "tasks", "@easter-review-desk-mcp/test-kit#browser:")
  const original = readFileSync(prototypeSnapshot, "utf8")
  const changed = original.replace('"/api/media/picture-15.svg"', '"/api/media/picture-51.svg"')
  expect(changed).not.toBe(original)
  for (const suite of ["app-shell", "chrome-app-launch", "image-pair"]) {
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
  expect(playwrightArgs("inbox", flags)).toEqual(["browser/inbox", ...flags])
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
