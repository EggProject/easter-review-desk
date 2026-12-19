import { planner } from "../config.ts"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { changedFiles, validateRange } from "./git-range.mts"
import { rootChecks } from "./root-checks.ts"
import { isTurboRootInput, turboRootInputs } from "./turbo-inputs.ts"
import { selectedTasks } from "./turbo-tasks.ts"

const globalFiles = [planner.manifest, planner.lockfile, planner.graph, ...planner.additionalGlobals]

interface Options {
  readonly planOnly: boolean
  readonly base: string
  readonly head: string
}

function parseArguments(argv: readonly string[]): Options | undefined {
  const planOnly = argv.includes(planner.planFlag)
  const positional = argv.filter((argument) => !argument.startsWith("--"))
  const base = positional[0]
  const head = positional[1]
  if (base === undefined || head === undefined || positional.length > 2) {
    return undefined
  }
  return { planOnly, base, head }
}

function readWorkspaces(root: string): string[] {
  const contents = readFileSync(join(root, planner.manifest), "utf8")
  const parsed: unknown = JSON.parse(contents)
  if (typeof parsed !== "object" || parsed === null || !("workspaces" in parsed)) {
    return []
  }
  const workspaces = parsed.workspaces
  if (!Array.isArray(workspaces)) {
    return []
  }
  return workspaces.filter((entry): entry is string => typeof entry === "string")
}

function isWorkspaceFile(path: string, workspaces: readonly string[]): boolean {
  return workspaces.some((folder) => path === folder || path.startsWith(`${folder}/`))
}

export function needsDependencies(
  changed: readonly string[],
  checks: readonly string[],
  workspaces: readonly string[],
  rootInputs: readonly string[],
): boolean {
  if (checks.length > 0) {
    return true
  }
  return changed.some(
    (path) => isWorkspaceFile(path, workspaces) || globalFiles.includes(path) || isTurboRootInput(path, rootInputs),
  )
}

export function main(argv: readonly string[]): number {
  const options = parseArguments(argv)
  if (options === undefined) {
    console.error(`usage: select.ts [${planner.planFlag}] <base> <head>`)
    return 2
  }

  const root = process.cwd()
  const range = { base: options.base, head: options.head }

  try {
    validateRange(root, range)
    const changed = changedFiles(root, range)
    const checks = rootChecks(changed)

    if (options.planOnly) {
      const workspaces = readWorkspaces(root)
      const rootInputs = turboRootInputs(root)
      console.log(`install ${needsDependencies(changed, checks, workspaces, rootInputs) ? "true" : "false"}`)
      for (const check of checks) {
        console.log(`check ${check}`)
      }
      return 0
    }

    for (const task of selectedTasks(root, range.base, range.head)) {
      console.log(`task ${task}`)
    }
    for (const check of checks) {
      console.log(`check ${check}`)
    }
    return 0
  } catch (error) {
    if (error instanceof Error) {
      console.error(`affected: ${error.message}`)
      return 2
    }
    throw error
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
