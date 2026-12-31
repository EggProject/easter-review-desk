import manifest from "../../package.json" with { type: "json" }
import hyper from "../../vendor/hyper.json" with { type: "json" }
import { execFileSync, spawnSync } from "node:child_process"
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

const root = join(import.meta.dir, "../..")
const fixtures = "scripts/quality/fixtures"
const implicitParameter = /parameter\.ts\(\d+,\d+\): error TS7006:/
const uncheckedIndex = /indexed\.ts\(\d+,\d+\): error TS2532:/
const floatingPromise = /@typescript-eslint\/no-floating-promises$/

function check(name: string, args: string[], expected?: RegExp, cwd = root): void {
  const result = spawnSync("bun", args, { cwd, encoding: "utf8" })
  const output = result.stdout + result.stderr

  if (result.error) {
    throw new Error(`${name}: could not start Bun`, { cause: result.error })
  }

  if (expected) {
    const diagnostic = output.split("\n").find((line) => expected.test(line))
    if (result.status !== null && result.status !== 0 && diagnostic) {
      console.log(`${name} (exit ${String(result.status)}): ${diagnostic}`)
      return
    }
  } else if (result.status === 0) {
    console.log(`${name} (exit 0)`)
    return
  }

  throw new Error(`${name}: unexpected result ${String(result.status ?? result.signal)}\n${output}`)
}

check("workspace boundary samples", ["scripts/quality/package-boundaries.test.ts"])
check("workspace boundaries", ["scripts/quality/package-boundaries.ts"])
check("parameter.ts", ["x", "tsc", "-p", `${fixtures}/tsconfig.parameter.json`], implicitParameter)
check("indexed.ts", ["x", "tsc", "-p", `${fixtures}/tsconfig.indexed.json`], uncheckedIndex)
check("promise.ts", ["x", "eslint", `${fixtures}/promise.ts`], floatingPromise)
check("good.ts typecheck", ["x", "tsc", "-p", `${fixtures}/tsconfig.json`])
check("good.ts lint", ["x", "eslint", `${fixtures}/good.ts`])

// Place each probe under scripts so the regular root entry points must discover it.
// Keep deliberately invalid inputs out of concurrent checks of the checkout.
const project = mkdtempSync(join(tmpdir(), "quality-"))
try {
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard",
    "--", "apps", "packages", "vendor/hyper.json", ...Object.values(hyper.workspaces),
    "scripts", ".github", ":(top,glob)*", "docs/prototype/src", ":(glob)docs/evidence/**/*.json"],
    { cwd: root, encoding: "utf8" })
  for (const name of files.split("\0").filter(Boolean)) {
    const source = join(root, name)
    if (!lstatSync(source, { throwIfNoEntry: false })) continue
    const destination = join(project, name)
    mkdirSync(dirname(destination), { recursive: true })
    copyFileSync(source, destination)
  }
  for (const workspace of [".", ...manifest.workspaces]) {
    const modules = join(workspace, "node_modules")
    symlinkSync(join(root, modules), join(project, modules), "dir")
  }
  const probes = mkdtempSync(join(project, "scripts/quality/probe-"))
  const guard = join(probes, "uncovered.ts")
  writeFileSync(guard, "export function uncovered(value: unknown): value is string { return typeof value === 'string' }\n")
  check("untested guard", ["scripts/quality/guards.ts", guard], /Untested type guard: .*uncovered\.ts uncovered$/, project)
  const factory = join(probes, "factory.test.ts")
  const definition = "export function create() { return (v: unknown): v is number => typeof v === 'number' }\n"
  writeFileSync(factory, definition + "const guard = create()\n")
  check("unused guard", ["scripts/quality/guards.ts", factory], /Untested type guard: .*factory\.test\.ts create$/, project)
  writeFileSync(factory, definition + "const guard = create()\nguard(1)\n")
  check("returned guard", ["scripts/quality/guards.ts", factory], undefined, project)
  const selection = "function select() { function valid(v: unknown): v is number { return typeof v === 'number' } return { valid } }\n"
  writeFileSync(factory, selection + "const { valid } = { valid: () => true }\nvalid()\n")
  check("unrelated binding", ["scripts/quality/guards.ts", factory], /Untested type guard: .*factory\.test\.ts valid$/, project)
  writeFileSync(factory, selection + "const { valid: matches } = select()\nmatches(1)\n")
  check("destructured guard", ["scripts/quality/guards.ts", factory], undefined, project)
  unlinkSync(factory)
  unlinkSync(guard)
  check("guard calls", ["scripts/quality/guards.ts"])

  const assertion = join(probes, "assertion.ts")
  const banned = /@typescript-eslint\/consistent-type-assertions$/
  writeFileSync(assertion, "export const value = 1 as number\n")
  check("assertion.ts", ["x", "eslint", assertion], banned, project)
  writeFileSync(assertion, "export const value = [1] as const satisfies readonly number[]\n")
  check("literal and satisfies", ["x", "eslint", assertion], undefined, project)
  const controller = join(project, ".github/scripts/assertion.ts")
  writeFileSync(controller, "export const value = <number>1\n")
  check("controller assertion", ["x", "eslint", controller], banned, project)
  unlinkSync(controller)

  // The released image runs Vite on Bun, where these two forms made only the release build fail.
  const restricted = /no-restricted-syntax$/
  const configuration = join(project, "apps/web/build-options.ts")
  const original = readFileSync(configuration, "utf8")
  writeFileSync(configuration, original + 'export const address = import.meta.resolve("vite")\n')
  check("bundled import.meta.resolve", ["x", "eslint", configuration], restricted, project)
  writeFileSync(configuration, original)
  check("web build configuration", ["x", "eslint", configuration], undefined, project)
  const loader = join(probes, "loader.ts")
  copyFileSync(join(root, fixtures, "loader.ts"), loader)
  for (const line of [/^\s*1:.*no-restricted-syntax$/, /^\s*2:.*no-restricted-syntax$/, /^\s*3:.*no-restricted-syntax$/,
    /^\s*4:.*no-restricted-syntax$/, /^\s*5:.*no-restricted-syntax$/]) {
    check("Vite loader override", ["x", "eslint", loader], line, project)
  }
  unlinkSync(loader)
  const script = join(project, ".github/scripts/loader.ts")
  copyFileSync(join(root, fixtures, "loader.ts"), script)
  check("controller loader override", ["x", "eslint", script], restricted, project)
  unlinkSync(script)

  const parameter = join(probes, "parameter.ts")
  copyFileSync(join(root, fixtures, "parameter.ts"), parameter)
  check("root scripts typecheck", ["run", "typecheck"], implicitParameter, project)
  unlinkSync(parameter)

  copyFileSync(join(root, fixtures, "promise.ts"), join(probes, "promise.ts"))
  check("root scripts lint", ["run", "lint"], floatingPromise, project)
} finally {
  rmSync(project, { recursive: true, force: true })
}
