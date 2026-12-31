import { createHash } from "node:crypto"
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export interface TestRun {
  readonly output: string
  readonly files: readonly string[]
}

export interface PreparedTests {
  readonly digest: string
  readonly runs: readonly TestRun[]
}

export function prepareTests(root: string, configs: string, expected: readonly string[]): PreparedTests {
  const folder = expected[0]?.split("/").slice(0, 2).join("/")
  if (!folder || !expected.every(file => file.startsWith(folder + "/"))) throw new Error("Invalid test owner " + expected.join(", "))
  const pkg = join(root, folder)
  // Turbo stores the reports with the task result, so their place cannot depend on the run.
  const output = join(pkg, ".turbo", "vitest-report.json")
  mkdirSync(configs, { recursive: true, mode: 0o700 })
  mkdirSync(join(pkg, ".turbo"), { recursive: true })
  // A report of an earlier run must never stand in for a missing one.
  rmSync(output, { force: true })
  const config = ["vitest.config.ts", "vite.config.ts"].find(name => existsSync(join(pkg, name)))
  const include = expected.map(file => file.slice(folder.length + 1)).sort()
  const options = { include, passWithNoTests: false, reporters: ["default", "json"], outputFile: { json: output } }
  const prefix = config ? `import original from ${JSON.stringify(join(pkg, config))}` : "const original = {}"
  const text = `${prefix}
export default async env => {
  const base = await (typeof original === "function" ? original(env) : original)
  return { ...base, test: { ...base.test, ...${JSON.stringify(options)} } }
}`
  writeFileSync(join(configs, folder.split("/")[1] + ".mjs"), text)
  return {
    // The settings name every selected file. The place of the checkout is left out, so another machine can use the result.
    digest: createHash("sha256").update(text.replaceAll(root + "/", "")).digest("hex"),
    runs: [{ output, files: expected }],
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
