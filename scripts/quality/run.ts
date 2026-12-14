import { spawnSync } from "node:child_process"
import { copyFileSync, mkdtempSync, rmSync, unlinkSync } from "node:fs"
import { join } from "node:path"

const root = join(import.meta.dir, "../..")
const fixtures = "scripts/quality/fixtures"
const implicitParameter = /parameter\.ts\(\d+,\d+\): error TS7006:/
const uncheckedIndex = /indexed\.ts\(\d+,\d+\): error TS2532:/
const floatingPromise = /@typescript-eslint\/no-floating-promises$/

function check(name: string, args: string[], expected?: RegExp): void {
  const result = spawnSync("bun", args, { cwd: root, encoding: "utf8" })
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
const probes = mkdtempSync(join(root, "scripts/quality/probe-"))
try {
  const parameter = join(probes, "parameter.ts")
  copyFileSync(join(root, fixtures, "parameter.ts"), parameter)
  check("root scripts typecheck", ["run", "typecheck"], implicitParameter)
  unlinkSync(parameter)

  copyFileSync(join(root, fixtures, "promise.ts"), join(probes, "promise.ts"))
  check("root scripts lint", ["run", "lint"], floatingPromise)
} finally {
  rmSync(probes, { recursive: true, force: true })
}
