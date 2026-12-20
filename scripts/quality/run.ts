import manifest from "../../package.json" with { type: "json" }
import { execFileSync, spawnSync } from "node:child_process"
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from "node:fs"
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
    "--", "apps", "packages", "scripts", "_github", ":(top,glob)*", "docs/prototype/src"],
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
  const parameter = join(probes, "parameter.ts")
  copyFileSync(join(root, fixtures, "parameter.ts"), parameter)
  check("root scripts typecheck", ["run", "typecheck"], implicitParameter, project)
  unlinkSync(parameter)

  copyFileSync(join(root, fixtures, "promise.ts"), join(probes, "promise.ts"))
  check("root scripts lint", ["run", "lint"], floatingPromise, project)
} finally {
  rmSync(project, { recursive: true, force: true })
}
