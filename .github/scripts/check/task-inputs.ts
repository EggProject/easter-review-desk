import { execFile } from "node:child_process"
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs"
import { availableParallelism } from "node:os"
import { join, matchesGlob } from "node:path"
import { promisify } from "node:util"
import type { turboConfig } from "../affected/turbo-inputs.ts"
import { bounded } from "../commits/local-ci-execution.ts"
import { record, strings, taskKind } from "../commits/local-ci-plan.ts"
import { ci, planner } from "../config.ts"

interface TaskEntry {
  readonly taskId: string
  readonly directory: string
  readonly inputs: Readonly<Record<string, unknown>>
  readonly dependencies: readonly string[]
  readonly cache: Readonly<Record<string, unknown>>
}

export function isTaskEntry(value: unknown): value is TaskEntry {
  return record(value) && typeof value.taskId === "string" && typeof value.directory === "string" &&
    record(value.inputs) && strings(value.dependencies) && record(value.cache)
}

export function readEntries(summary: string): readonly TaskEntry[] {
  const parsed: unknown = JSON.parse(summary)
  if (!record(parsed) || !Array.isArray(parsed.tasks) || !parsed.tasks.every(isTaskEntry)) throw new Error("Invalid Turbo summary")
  return parsed.tasks
}

// A local or GitHub cache hit ran with the same inputs under this check before. A build machine uploads
// a result of the remote cache before any check can refuse it, so such a hit is checked like an executed task.
export function uncheckedReaders(tasks: readonly TaskEntry[]) {
  return tasks.filter(task => (task.cache.status !== "HIT" || task.cache.source === "REMOTE")
    && ["lint", "typecheck"].includes(taskKind(task.taskId)))
}

function coveredFiles(tasks: readonly TaskEntry[], task: TaskEntry, covered = new Set<string>()) {
  for (const input of Object.keys(task.inputs)) covered.add(join(task.directory, input))
  for (const id of task.dependencies) {
    const dependency = tasks.find(entry => entry.taskId === id)
    if (!dependency) throw new Error("Missing Turbo dependency " + id)
    coveredFiles(tasks, dependency, covered)
  }
  return covered
}

export function uncoveredFiles(tasks: readonly TaskEntry[], task: TaskEntry, files: readonly string[]) {
  const covered = coveredFiles(tasks, task)
  return [...new Set(files)].filter(file => !covered.has(file)).sort()
}

function withDependencies(tasks: readonly TaskEntry[], task: TaskEntry, found = new Set<TaskEntry>()) {
  if (found.has(task)) return found
  found.add(task)
  for (const id of task.dependencies) {
    const dependency = tasks.find(entry => entry.taskId === id)
    if (!dependency) throw new Error("Missing Turbo dependency " + id)
    withDependencies(tasks, dependency, found)
  }
  return found
}

const ownFiles = "$TURBO_DEFAULT$"
const shared = "$TURBO_ROOT$/"

function declares(graph: ReturnType<typeof turboConfig>, task: TaskEntry, file: string) {
  const listed = (graph.tasks[task.taskId] ?? graph.tasks[taskKind(task.taskId)])?.inputs
  // Turbo takes every file of the package when a task names no inputs.
  const inputs = listed?.length ? listed : [ownFiles]
  // Turbo reports an empty directory for a root check. Its default input set covers the repository.
  const local = task.directory === "" ? task.taskId.startsWith("//#") : file.startsWith(task.directory + "/")
  const matches = (pattern: string) => pattern === ownFiles ? local
    : matchesGlob(file, pattern.startsWith(shared) ? pattern.slice(shared.length) : join(task.directory, pattern))
  return inputs.some(input => !input.startsWith("!") && matches(input)) && !inputs.some(input => input.startsWith("!") && matches(input.slice(1)))
}

// A deleted file is in no list of files. Only a pattern of the task or of a dependency shows that the file was part of the key.
export function undeclaredFiles(graph: ReturnType<typeof turboConfig>, tasks: readonly TaskEntry[], task: TaskEntry, files: readonly string[]) {
  const readers = [...withDependencies(tasks, task)]
  return [...new Set(files)].filter(file => !readers.some(reader => declares(graph, reader, file))).sort()
}

export async function checkReaderInputs(
  summaries: readonly (readonly TaskEntry[])[],
  capacity: number,
  listFiles: (task: TaskEntry) => Promise<readonly string[]>,
) {
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new RangeError("Expected a positive compiler count")
  const readers = summaries.flatMap(tasks => uncheckedReaders(tasks).map(task => ({ tasks, task })))
  const results: { task: string; files: string[] }[] = []
  // Every remote hit still needs its own TypeScript program. Bound live compilers across all summaries.
  const failures = await bounded([...readers.entries()], capacity, new AbortController().signal, async ([index, { tasks, task }]) => {
    results[index] = { task: task.taskId, files: uncoveredFiles(tasks, task, await listFiles(task)) }
  })
  if (failures.length) throw new AggregateError(failures, "Could not check task inputs")
  return results
}

if (import.meta.main) {
  const root = realpathSync(process.cwd())
  const run = promisify(execFile)
  const runs = join(root, ".turbo/runs")
  const summaries = existsSync(runs) ? readdirSync(runs).filter(name => name.endsWith(".json"))
    .map(name => readEntries(readFileSync(join(runs, name), "utf8"))) : []
  const { stdout } = await run("git", ["ls-files", "-z"], { maxBuffer: planner.maxBufferBytes })
  const tracked = new Set(stdout.split("\0"))
  const results = await checkReaderInputs(summaries, availableParallelism(), async task => {
    const listing = await run(ci.bunx, ["tsc", "--project", "tsconfig.json", "--listFilesOnly"],
      { cwd: join(root, task.directory), maxBuffer: planner.maxBufferBytes })
    const program = listing.stdout.split("\n").filter(file => file.startsWith(root + "/")).map(file => file.slice(root.length + 1))
    if (!program.length) throw new Error("Empty program of " + task.taskId)
    return program.filter(file => tracked.has(file))
  })
  for (const { task, files } of results) {
    console.log("Checked the inputs of", task)
    for (const file of files) console.error(`${task} reads ${file}, which is missing from its inputs in ${planner.graph}`)
  }
  if (results.some(({ files }) => files.length)) process.exitCode = 1
}
