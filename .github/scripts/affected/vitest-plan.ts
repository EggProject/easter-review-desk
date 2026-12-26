import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join, matchesGlob } from "node:path"

export interface TestRun {
  readonly output: string
  readonly files: readonly string[]
}

export interface PreparedTests {
  readonly digest: string
  readonly runs: readonly TestRun[]
}

interface DatabaseSettings {
  readonly tests: { readonly database: { readonly variable: string; readonly pglite: string; readonly sqliteOnly: readonly string[] } }
}

export function isDatabaseSettings(value: unknown): value is DatabaseSettings {
  if (typeof value !== "object" || value === null || !("tests" in value)) return false
  const { tests } = value
  if (typeof tests !== "object" || tests === null || !("database" in tests)) return false
  const { database } = tests
  return typeof database === "object" && database !== null &&
    "variable" in database && typeof database.variable === "string" && !!database.variable &&
    "pglite" in database && typeof database.pglite === "string" && !!database.pglite &&
    "sqliteOnly" in database && Array.isArray(database.sqliteOnly) &&
    database.sqliteOnly.every(pattern => typeof pattern === "string")
}

function databaseSettings(pkg: string) {
  const path = join(pkg, "config.json")
  if (!existsSync(path)) return undefined
  const settings: unknown = JSON.parse(readFileSync(path, "utf8"))
  return isDatabaseSettings(settings) ? settings.tests.database : undefined
}

export function prepareTests(root: string, configs: string, expected: readonly string[]): PreparedTests {
  const folder = expected[0]?.split("/").slice(0, 2).join("/")
  if (!folder || !expected.every(file => file.startsWith(folder + "/"))) throw new Error("Invalid test owner " + expected.join(", "))
  const pkg = join(root, folder)
  // Turbo stores the reports with the task result, so their place cannot depend on the run.
  const output = join(pkg, ".turbo", "vitest-report.json")
  const pgliteOutput = join(pkg, ".turbo", "vitest-report-pglite.json")
  mkdirSync(configs, { recursive: true, mode: 0o700 })
  mkdirSync(join(pkg, ".turbo"), { recursive: true })
  // A report of an earlier run must never stand in for a missing one.
  for (const path of [output, pgliteOutput]) rmSync(path, { force: true })
  const config = ["vitest.config.ts", "vite.config.ts"].find(name => existsSync(join(pkg, name)))
  const include = expected.map(file => file.slice(folder.length + 1)).sort()
  const options = { include, passWithNoTests: false, reporters: ["default", "json"], outputFile: { json: output } }
  const prefix = config ? `import original from ${JSON.stringify(join(pkg, config))}` : "const original = {}"
  // A task that runs its files once per database would overwrite the first report with the second.
  const database = databaseSettings(pkg)
  const report = database
    ? `process.env[${JSON.stringify(database.variable)}] === ${JSON.stringify(database.pglite)} ? ${JSON.stringify({ outputFile: { json: pgliteOutput } })} : {}`
    : "{}"
  const text = `${prefix}
export default async env => {
  const base = await (typeof original === "function" ? original(env) : original)
  return { ...base, test: { ...base.test, ...${JSON.stringify(options)}, ...(${report}) } }
}`
  writeFileSync(join(configs, folder.split("/")[1] + ".mjs"), text)
  const pglite = database
    ? expected.filter(file => !database.sqliteOnly.some(pattern => matchesGlob(file.slice(folder.length + 1), pattern))) : []
  return {
    // The settings name every selected file. The place of the checkout is left out, so another machine can use the result.
    digest: createHash("sha256").update(text.replaceAll(root + "/", "")).digest("hex"),
    runs: [{ output, files: expected }, ...(pglite.length ? [{ output: pgliteOutput, files: pglite }] : [])],
  }
}

export function testEnvironment(configs: string, prepared: readonly PreparedTests[]) {
  const digests = prepared.map(tests => tests.digest).sort()
  return {
    REVIEW_DESK_TEST_CONFIGS: configs,
    // Turbo hashes this variable and never the random folder above.
    REVIEW_DESK_TEST_SELECTION: createHash("sha256").update(digests.join("\n")).digest("hex"),
  }
}
