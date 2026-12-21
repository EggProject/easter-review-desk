import { ci, planner, telemetry } from "../config.ts"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import { isDeepStrictEqual } from "node:util"
import { turboConfig } from "./turbo-inputs.ts"
import { changedFiles, type CommitRange } from "./git-range.mts"

const taskNames = ["lint", "typecheck", "test", "build"] as const

interface DryRunTask {
  readonly resolvedTaskDefinition?: unknown
  readonly inputs?: unknown
  readonly command?: unknown
  readonly directory?: unknown
  readonly taskId: string
  readonly dependencies: readonly string[]
}

interface DryRun {
  readonly globalCacheInputs?: unknown
  readonly tasks: readonly DryRunTask[]
}

export function isDryRunTask(value: unknown): value is DryRunTask {
  return typeof value === "object" && value !== null && "taskId" in value && typeof value.taskId === "string"
    && /^[^#\s]+#[^#\s]+$/u.test(value.taskId)
    && "dependencies" in value && Array.isArray(value.dependencies)
    && value.dependencies.every((dependency) => typeof dependency === "string")
}

export function isDryRun(value: unknown): value is DryRun {
  if (typeof value !== "object" || value === null) {
    return false
  }
  const tasks = "tasks" in value ? value.tasks : undefined
  return Array.isArray(tasks) && tasks.every(isDryRunTask)
}

function turboCommand(root: string): readonly [string, ...string[]] {
  const override = process.env[planner.turboOverride]
  if (override !== undefined && override !== "") {
    return [override]
  }
  const local = join(root, planner.localTurbo)
  if (existsSync(local)) {
    return [local]
  }
  return [ci.bunx, planner.turboPackage]
}

function dryRunTasks(
  root: string, names: readonly string[], flags: readonly string[], range: CommitRange | undefined,
  binaryRoot = root,
): DryRun {
  const [command, ...prefix] = turboCommand(binaryRoot)
  const result = spawnSync(command, [...prefix, "run", ...names, ...flags, "--dry=json"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: planner.maxBufferBytes,
    env: {
      ...process.env,
      ...(range === undefined ? {} : { [planner.baseVariable]: range.base, [planner.headVariable]: range.head }),
      ...telemetry,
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
  indexGraph(parsed.tasks)
  return parsed
}

function indexGraph(tasks: readonly DryRunTask[]) {
  const graph = new Map(tasks.map((task) => [task.taskId, task]))
  if (graph.size !== tasks.length) throw new Error("duplicate Turbo task")
  const visiting = new Set<string>()
  const visited = new Set<string>()
  function visit(id: string): void {
    if (visited.has(id)) return
    const task = graph.get(id)
    if (!task || visiting.has(id)) throw new Error(`invalid Turbo dependency: ${id}`)
    visiting.add(id)
    for (const dependency of task.dependencies) visit(dependency)
    visiting.delete(id)
    visited.add(id)
  }
  for (const id of graph.keys()) visit(id)
  return graph
}

function complete(task: DryRunTask): boolean {
  return typeof task.resolvedTaskDefinition === "object" && task.resolvedTaskDefinition !== null
    && !Array.isArray(task.resolvedTaskDefinition)
    && "cache" in task.resolvedTaskDefinition && typeof task.resolvedTaskDefinition.cache === "boolean"
    && "inputs" in task.resolvedTaskDefinition && Array.isArray(task.resolvedTaskDefinition.inputs)
    && task.resolvedTaskDefinition.inputs.every((input) => typeof input === "string")
    && typeof task.inputs === "object" && task.inputs !== null && !Array.isArray(task.inputs)
    && Object.values(task.inputs).every((hash) => typeof hash === "string" && hash.length > 0)
    && typeof task.command === "string" && !!task.command && typeof task.directory === "string" && !!task.directory
}

function compare(before: DryRun, after: DryRun, only: boolean): Set<string> {
  const previous = indexGraph(before.tasks)
  const current = indexGraph(after.tasks)
  const both = [...before.tasks, ...after.tasks]
  if (!isDeepStrictEqual(before.globalCacheInputs, after.globalCacheInputs)) return new Set(current.keys())

  const changed = new Set<string>()
  const direct = new Set<string>()
  const consumers = new Map<string, Set<string>>()
  for (const task of both) {
    const id = task.taskId
    for (const dependency of task.dependencies) {
      const ids = consumers.get(dependency) ?? new Set<string>()
      ids.add(id)
      consumers.set(dependency, ids)
    }
    const old = previous.get(id)
    const next = current.get(id)
    if (!old || !next || old.command !== next.command || old.directory !== next.directory
      || !isDeepStrictEqual(old.resolvedTaskDefinition, next.resolvedTaskDefinition)
      || !isDeepStrictEqual(new Set(old.dependencies), new Set(next.dependencies))) {
      changed.add(id)
    } else if (!isDeepStrictEqual(old.inputs, next.inputs)) {
      // Browser inputs deliberately exclude unrelated changes to prerequisite builds.
      if (only) direct.add(id)
      else changed.add(id)
    }
  }
  for (const id of changed) {
    for (const consumer of consumers.get(id) ?? []) changed.add(consumer)
  }
  for (const id of direct) changed.add(id)
  if (!only) {
    for (const id of changed) {
      for (const dependency of current.get(id)?.dependencies ?? []) changed.add(dependency)
    }
  }
  return changed
}

function configTasks(root: string, base: string, names: readonly string[], only: boolean): readonly DryRunTask[] {
  const folder = mkdtempSync(join(tmpdir(), "turbo-base-"))
  try {
    for (const args of [["clone", ...planner.cloneFlags, "--", root, folder], ["checkout", "--detach", base]]) {
      const result = spawnSync("git", args, { cwd: folder, encoding: "utf8" })
      if (result.error || result.status !== 0) throw new Error(`could not read Turbo base: ${result.stderr}`, { cause: result.error })
    }
    const { tasks, ...globals } = turboConfig(folder)
    const { tasks: headTasks, ...headGlobals } = turboConfig(root)
    const oldNames = only ? Object.keys(tasks).filter((id) => id.includes("#browser:")) : names
    const before = dryRunTasks(folder, oldNames.length ? oldNames : taskNames, [], undefined, root)
    const after = dryRunTasks(root, names, [], undefined)
    const registered = (config: typeof tasks) => Object.keys(config).filter((id) =>
      id.includes("#") && names.includes(id.split("#")[1] ?? ""))
    const expected = only ? names : registered(headTasks)
    if (!after.tasks.length || expected.some((name) =>
      !(name in headTasks) || !after.tasks.some(({ taskId }) => taskId === name))) {
      throw new Error("incomplete Turbo graph")
    }
    const oldExpected = only ? oldNames : registered(tasks)
    const completeBase = before.tasks.length > 0 && oldExpected.every((id) => before.tasks.some((task) => task.taskId === id))
    if (!completeBase || ![before, after].every(run =>
      typeof run.globalCacheInputs === "object" && run.globalCacheInputs !== null &&
      !Array.isArray(run.globalCacheInputs) && run.tasks.every(complete))) {
      throw new Error("incomplete Turbo comparison")
    }
    const selected = isDeepStrictEqual(globals, headGlobals) ? compare(before, after, only) : undefined
    return after.tasks.filter(({ taskId }) => (!only || names.includes(taskId)) && (!selected || selected.has(taskId)))
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

export function affectedTasks(
  root: string, base: string, head: string, names: readonly string[], only = false,
): readonly DryRunTask[] {
  if (changedFiles(root, { base, head }).includes(planner.graph)) {
    // The comparison clone does not inherit the source checkout's remote refs.
    const ancestor = spawnSync("git", ["merge-base", base, head], { cwd: root, encoding: "utf8" })
    if (ancestor.error || ancestor.status !== 0 || !ancestor.stdout.trim()) {
      throw new Error("Cannot resolve Turbo merge base: " + ancestor.stderr, { cause: ancestor.error })
    }
    return configTasks(root, ancestor.stdout.trim(), names, only)
  }
  return dryRunTasks(root, names, only ? [planner.affectedFlag, planner.onlyFlag] : [planner.affectedFlag], { base, head }).tasks
}

export function taskGraph(root: string, names: readonly string[]): readonly DryRunTask[] {
  return dryRunTasks(root, names, [], undefined).tasks
}

export function selectedTasks(root: string, base: string, head: string): string[] {
  return affectedTasks(root, base, head, taskNames)
    .map((task) => task.taskId)
    .sort((left, right) => left.localeCompare(right))
}
