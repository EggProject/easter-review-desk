import { readFileSync } from "node:fs"
import { matchesGlob } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import ts from "typescript"
import { importedInputs } from "./inputs.ts"
import { browserSuites } from "./suites.ts"

const config = new URL("../../../../turbo.json", import.meta.url)
const manifest = new URL("../../package.json", import.meta.url)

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
    const inputs: unknown = expect.arrayContaining([
      `browser/${suite}/**`,
      `goldens/${suite}/**`,
      "playwright.config.ts",
      "$TURBO_ROOT$/scripts/browser/**",
      "$TURBO_ROOT$/.github/workflows/ci.yml",
    ])
    expect(definition).toMatchObject({ cache: false, inputs })
    expect(script).toBe(JSON.stringify(`bun --cwd ../.. run browser ${suite} --update-snapshots=none`))
  }
}

it.effect("registers exactly one uncached task and script for each Playwright suite", () => Effect.sync(() => {
  verify(readFileSync(config, "utf8"), readFileSync(manifest, "utf8"))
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

it.effect("declares the transitive inputs of every suite", () => Effect.sync(() => {
  const configText = readFileSync(config, "utf8")
  const registrations = browserEntries(configText, "tasks", "@easter-review-desk-mcp/test-kit#browser:")
  expect(registrations).toHaveLength(48)
  for (const [suite, definition] of registrations) {
    const inputs = inputsFor(JSON.parse(definition))
    const missing = importedInputs(suite).filter((file) => !inputs.some((input) => matchesGlob(file, input)))
    expect(missing, suite).toEqual([])
  }
}))
