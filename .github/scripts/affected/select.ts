import { checks as ids, planner } from "../config.ts"
import { prepareTests } from "./vitest-plan.ts"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { changedFiles, validateRange } from "./git-range.mts"
import { rootCheckIds, rootChecks } from "./root-checks.ts"
import { isTurboRootInput, turboRootInputs } from "./turbo-inputs.ts"
import { testPlan } from "./test-plan.ts"
import { declaredInput } from "./test-files.ts"

const globalFiles = [planner.manifest, planner.lockfile, planner.graph, ...planner.additionalGlobals]

interface Options {
  readonly selection: boolean
  readonly planOnly: boolean
  readonly base: string
  readonly head: string
}

function parseArguments(argv: readonly string[]): Options | undefined {
  const planOnly = argv[0] === planner.planFlag
  const selection = argv[0] === planner.selectionFlag
  const positional = planOnly || selection ? argv.slice(1) : argv
  if (positional.some(argument => argument.startsWith("--"))) return undefined
  const base = positional[0]
  const head = positional[1]
  if (base === undefined || head === undefined || positional.length > 2) {
    return undefined
  }
  return { selection, planOnly, base, head }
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
  return workspaces.filter(isWorkspaceName)
}

export function isWorkspaceName(entry: unknown): entry is string {
  return typeof entry === "string"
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
    (path) => declaredInput(path) || isWorkspaceFile(path, workspaces) || globalFiles.includes(path) || isTurboRootInput(path, rootInputs),
  )
}

export async function main(argv: readonly string[]): Promise<number> {
  const options = parseArguments(argv)
  if (options === undefined) {
    console.error(`usage: select.ts [${planner.planFlag}|${planner.selectionFlag}] <base> <head>`)
    return 2
  }

  const root = process.cwd()
  const range = { base: options.base, head: options.head }

  try {
    validateRange(root, range)
    const changed = changedFiles(root, range)
    const workspaces = readWorkspaces(root)
    const checks = rootChecks(changed, workspaces)
    const exempt = changed.filter(path => planner.noTestInputs.includes(path))
    for (const path of exempt) {
      if (declaredInput(path) || isTurboRootInput(path, turboRootInputs(root)) || rootChecks([path], []).length) throw new Error("Declared test input cannot be exempt: " + path)
    }

    if (options.planOnly) {
      const rootInputs = turboRootInputs(root)
      const install = needsDependencies(changed, checks, workspaces, rootInputs)
      if (!install && exempt.length !== changed.length) {
        throw new Error("Unclassified test input " + changed.find(path => !exempt.includes(path)))
      }
      console.log(`install ${install ? "true" : "false"}`)
      for (const check of checks) {
        console.log(`check ${check}`)
      }
      return 0
    }

    const result = await testPlan(root, range, changed)
    if (options.selection) console.log("selection " + JSON.stringify({ ...range, files: result.files }))
    // The legacy controller shares a checkout between planning and Turbo.
    if (!options.selection && process.env.CI === "true" &&
      process.env[planner.baseVariable] === range.base && process.env[planner.headVariable] === range.head) {
      const byPackage = new Map<string, string[]>()
      for (const { file } of result.files) {
        const folder = file.split("/").slice(0, 2).join("/")
        const files = byPackage.get(folder) ?? []
        files.push(file)
        byPackage.set(folder, files)
      }
      for (const files of byPackage.values()) prepareTests(root, join(root, ".turbo", "selection"), files)
    }
    for (const task of result.tasks) {
      console.log(`task ${task}`)
    }
    const selected = options.selection
      ? checks.filter(id => id !== ids.affected)
      : rootCheckIds.filter(id => id === ids.affected ? result.affected : checks.includes(id))
    for (const check of selected) console.log("check " + check)
    if (options.selection && result.affected) console.log("check " + ids.affected)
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
  process.exitCode = await main(process.argv.slice(2))
}
