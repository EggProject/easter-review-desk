import { readFileSync } from "node:fs"
import { join, matchesGlob } from "node:path"

const rootPrefix = "$TURBO_ROOT$/"

interface TaskConfig {
  readonly inputs?: readonly string[]
}

function isTaskConfig(value: unknown): value is TaskConfig {
  if (typeof value !== "object" || value === null) {
    return false
  }
  if (!("inputs" in value) || value.inputs === undefined) {
    return true
  }
  return Array.isArray(value.inputs) && value.inputs.every((entry) => typeof entry === "string")
}

interface TurboConfig {
  readonly tasks: Readonly<Record<string, TaskConfig>>
}

function isTurboConfig(value: unknown): value is TurboConfig {
  if (typeof value !== "object" || value === null || !("tasks" in value)) {
    return false
  }
  const tasks = value.tasks
  return typeof tasks === "object" && tasks !== null && Object.values(tasks).every(isTaskConfig)
}

export function turboRootInputs(root: string): string[] {
  const parsed: unknown = JSON.parse(readFileSync(join(root, "turbo.json"), "utf8"))
  if (!isTurboConfig(parsed)) {
    throw new Error("turbo.json has no task list")
  }
  return Object.values(parsed.tasks)
    .flatMap((task) => task.inputs ?? [])
    .filter((input) => input.startsWith(rootPrefix))
    .map((input) => input.slice(rootPrefix.length))
}

export function isTurboRootInput(path: string, rootInputs: readonly string[]): boolean {
  return rootInputs.some((pattern) => matchesGlob(path, pattern))
}
