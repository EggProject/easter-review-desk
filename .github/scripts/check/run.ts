import { spawnSync } from "node:child_process"
import { globSync } from "node:fs"
import { join } from "node:path"

import { ci, checks } from "../config.ts"
import { isRootCheckId, qualityPath, skillTestPattern, type RootCheckId } from "../affected/root-checks.ts"

interface CheckStep {
  readonly command: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly requiredFiles?: string
}

const root = process.cwd()

// Turbo hands its remote cache settings to every task, and no root check needs them.
const environment = { ...process.env, TURBO_API: "", TURBO_TEAM: "", TURBO_TOKEN: "", TURBO_REMOTE_CACHE_SIGNATURE_KEY: "" }

const settings = ci.root
const steps: Record<RootCheckId, readonly CheckStep[]> = {
  [checks.typecheck]: [{ command: ci.bunx, args: [...settings.compiler, `${qualityPath}/${settings.project}`], cwd: root }],
  [checks.lint]: [{
    command: ci.bunx,
    args: [settings.linter, settings.scripts, ".github/scripts", settings.excludeFlag, `${qualityPath}/${settings.fixtures}/`],
    cwd: root,
  }],
  [checks.quality]: [{ command: settings.bun, args: ["run", settings.qualityScript], cwd: root }],
  [checks.affected]: [{ command: settings.bun, args: ["run", settings.affectedScript], cwd: join(root, settings.testKit) }],
  [checks.prototype]: settings.prototypeSteps.map((args) => ({
    command: settings.npm, args, cwd: join(root, settings.prototype),
  })),
  [checks.skillTests]: [{
    command: settings.skillTests.command,
    args: [...settings.skillTests.arguments, skillTestPattern],
    cwd: root,
    requiredFiles: skillTestPattern,
  }],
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
    const commands = steps[check]
    if (!commands) throw new Error(`Missing commands for ${check}`)
    for (const step of commands) {
      // node --test succeeds when its pattern matches nothing, so moved tests would pass without running.
      if (step.requiredFiles !== undefined && globSync(step.requiredFiles, { cwd: step.cwd }).length === 0) {
        console.error(`check ${check}: no file matches ${step.requiredFiles}`)
        return 1
      }
      console.log(`check ${check}: ${step.command} ${step.args.join(" ")}`)
      const result = spawnSync(step.command, step.args, { cwd: step.cwd, stdio: "inherit", env: environment })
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
