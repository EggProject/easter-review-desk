import { planner } from "../config.ts"
import { readFileSync } from "node:fs"
import { join, matchesGlob } from "node:path"

const rootPrefix = "$TURBO_ROOT$/"

interface TaskConfig {
  readonly inputs?: readonly string[]
}

export function isTaskConfig(value: unknown): value is TaskConfig {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false
  }
  if (!("inputs" in value) || value.inputs === undefined) {
    return true
  }
  return Array.isArray(value.inputs) && value.inputs.every((entry) => typeof entry === "string")
}

interface TurboConfig {
  readonly globalDependencies?: readonly string[]
  readonly tasks: Readonly<Record<string, TaskConfig>>
}

export function isTurboConfig(value: unknown): value is TurboConfig {
  if (typeof value !== "object" || value === null || !("tasks" in value)) {
    return false
  }
  const tasks = value.tasks
  return typeof tasks === "object" && tasks !== null && !Array.isArray(tasks) && Object.values(tasks).every(isTaskConfig)
    && (!("globalDependencies" in value) || (Array.isArray(value.globalDependencies)
      && value.globalDependencies.every((entry) => typeof entry === "string")))
}

export function turboConfig(root: string): TurboConfig {
  const parsed: unknown = JSON.parse(readFileSync(join(root, planner.graph), "utf8"))
  if (!isTurboConfig(parsed)) {
    throw new Error(`${planner.graph} has no task list`)
  }
  return parsed
}

export function turboRootInputs(root: string): string[] {
  const parsed = turboConfig(root)
  const inputs = Object.values(parsed.tasks)
    .flatMap((task) => task.inputs ?? [])
    .filter((input) => input.startsWith(rootPrefix))
    .map((input) => input.slice(rootPrefix.length))
  return [...inputs, ...parsed.globalDependencies ?? []]
}

export function isTurboRootInput(path: string, rootInputs: readonly string[]): boolean {
  return rootInputs.some((pattern) => matchesGlob(path, pattern))
}
