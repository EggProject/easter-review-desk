import { spawnSync } from "node:child_process"
import { join } from "node:path"

import { isRootCheckId, type RootCheckId } from "../affected/root-checks.ts"

interface CheckStep {
  readonly command: string
  readonly args: readonly string[]
  readonly cwd: string
}

const root = process.cwd()

const steps: Record<RootCheckId, readonly CheckStep[]> = {
  "root-typecheck": [{ command: "bunx", args: ["tsc", "-p", "scripts/quality/tsconfig.json"], cwd: root }],
  "root-lint": [
    {
      command: "bunx",
      args: ["eslint", "scripts", "--ignore-pattern", "scripts/quality/fixtures/"],
      cwd: root,
    },
  ],
  quality: [{ command: "bun", args: ["run", "test:quality"], cwd: root }],
  "ci-affected": [{ command: "bun", args: ["run", "test:ci-affected"], cwd: join(root, "packages/test-kit") }],
  prototype: [
    { command: "npm", args: ["ci"], cwd: join(root, "docs/prototype") },
    { command: "npm", args: ["run", "typecheck"], cwd: join(root, "docs/prototype") },
    { command: "npm", args: ["run", "lint"], cwd: join(root, "docs/prototype") },
    { command: "npm", args: ["test"], cwd: join(root, "docs/prototype") },
    { command: "npm", args: ["run", "build"], cwd: join(root, "docs/prototype") },
  ],
}

function main(argv: readonly string[]): number {
  if (argv.length === 0) {
    console.error("usage: run.ts <check> [check...]")
    return 2
  }

  const unknown = argv.filter((check) => !isRootCheckId(check))
  if (unknown.length > 0) {
    console.error(`unknown root checks: ${unknown.join(", ")}`)
    return 2
  }

  for (const check of argv) {
    if (!isRootCheckId(check)) {
      continue
    }
    for (const step of steps[check]) {
      console.log(`check ${check}: ${step.command} ${step.args.join(" ")}`)
      const result = spawnSync(step.command, step.args, { cwd: step.cwd, stdio: "inherit" })
      if (result.error !== undefined) {
        console.error(`could not run ${step.command}: ${result.error.message}`)
        return 2
      }
      if (result.status !== 0) {
        return result.status ?? 1
      }
    }
  }

  return 0
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}

export { main }
