import { existsSync } from "node:fs"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import type { CommitRange } from "./git-range.mts"

const taskNames = ["lint", "typecheck", "test", "build"] as const

interface DryRunTask {
  readonly taskId: string
  readonly dependencies: readonly string[]
}

interface DryRun {
  readonly tasks: readonly DryRunTask[]
}

function isDryRunTask(value: unknown): value is DryRunTask {
  return typeof value === "object" && value !== null && "taskId" in value && typeof value.taskId === "string"
    && "dependencies" in value && Array.isArray(value.dependencies)
    && value.dependencies.every((dependency) => typeof dependency === "string")
}

function isDryRun(value: unknown): value is DryRun {
  if (typeof value !== "object" || value === null) {
    return false
  }
  const tasks = "tasks" in value ? value.tasks : undefined
  return Array.isArray(tasks) && tasks.every(isDryRunTask)
}

function turboCommand(root: string): readonly string[] {
  const override = process.env.TURBO_BIN
  if (override !== undefined && override !== "") {
    return [override]
  }
  const local = join(root, "node_modules", ".bin", "turbo")
  if (existsSync(local)) {
    return [local]
  }
  return ["bunx", "turbo"]
}

function dryRunTasks(
  root: string, names: readonly string[], flags: readonly string[], range: CommitRange | undefined,
): readonly DryRunTask[] {
  const [command, ...prefix] = turboCommand(root)
  const result = spawnSync(command ?? "turbo", [...prefix, "run", ...names, ...flags, "--dry=json"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    env: {
      ...process.env,
      ...(range === undefined ? {} : { TURBO_SCM_BASE: range.base, TURBO_SCM_HEAD: range.head }),
      TURBO_TELEMETRY_DISABLED: "1",
      DO_NOT_TRACK: "1",
    },
  })
  if (result.error !== undefined) {
    throw new Error(`could not run turbo: ${result.error.message}`, { cause: result.error })
  }
  if (result.status !== 0) {
    throw new Error(`turbo did not list the affected tasks:\n${result.stderr}`)
  }

  const parsed: unknown = JSON.parse(result.stdout)
  if (!isDryRun(parsed)) {
    throw new Error("turbo did not return a task list")
  }
  return parsed.tasks
}

export function affectedTasks(
  root: string, base: string, head: string, names: readonly string[], only = false,
): readonly DryRunTask[] {
  return dryRunTasks(root, names, only ? ["--affected", "--only"] : ["--affected"], { base, head })
}

export function taskGraph(root: string, names: readonly string[]): readonly DryRunTask[] {
  return dryRunTasks(root, names, [], undefined)
}

export function selectedTasks(root: string, base: string, head: string): string[] {
  return affectedTasks(root, base, head, taskNames)
    .map((task) => task.taskId)
    .sort((left, right) => left.localeCompare(right))
}
