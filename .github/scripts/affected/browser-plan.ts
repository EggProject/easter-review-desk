import { ci, planner } from "../config.ts"
import { readFileSync } from "node:fs"
import { join, matchesGlob } from "node:path"
import { browserInputs, type turboConfig } from "./turbo-inputs.ts"
import { validateRange } from "./git-range.mts"
import { affectedTasks, taskGraph } from "./turbo-tasks.ts"

export const taskPrefix = "@easter-review-desk/test-kit#browser:"

// The selection log keeps the owner and the inputs for both cached and
// sharded suites without changing the matrix passed between Actions jobs.
export function browserReasons(owner: string, changed: readonly string[], current: ReturnType<typeof turboConfig>, prior = current) {
  const inputs = [...new Set([current, prior])].flatMap(graph =>
    [...browserInputs(graph, owner), ...graph.globalDependencies ?? []])
  const reasons = changed.filter(path => inputs.some(pattern => matchesGlob(path, pattern)))
  const configuration = [planner.manifest, planner.lockfile, ci.root.testKit + "/" + planner.manifest, ...planner.additionalGlobals]
  for (const path of changed) {
    if (configuration.includes(path) && !reasons.includes(path)) reasons.push(path)
  }
  if (!reasons.length && changed.includes(planner.graph)) reasons.push(planner.graph)
  if (!reasons.length) throw new Error("Missing browser input for " + owner)
  return reasons.sort()
}

interface BrowserGroup {
  readonly id: number
  readonly suites: string
  readonly prerequisites: string
}

export function browserPlan(root: string, base: string, head: string): { include: BrowserGroup[] } {
  validateRange(root, { base, head })
  const config: unknown = JSON.parse(readFileSync(join(root, planner.graph), "utf8"))
  if (typeof config !== "object" || config === null || !("tasks" in config)
    || typeof config.tasks !== "object" || config.tasks === null) {
    throw new Error(`${planner.graph} has no task list`)
  }
  const names = Object.keys(config.tasks).filter((name) => name.startsWith(taskPrefix)).sort()
  if (names.length === 0 || names.some((name) => !/^[a-z0-9][a-z0-9-]*$/.test(name.slice(taskPrefix.length)))) {
    throw new Error(`${planner.graph} has invalid browser task names`)
  }
  // Build prerequisites may have wider inputs than the browser tests that consume their output.
  const ids = affectedTasks(root, base, head, names, true).map(({ taskId }) => taskId).sort()
  if (ids.length === 0) return { include: [] }
  if (new Set(ids).size !== ids.length || ids.some((id) => !names.includes(id))) {
    throw new Error("duplicate or foreign affected browser task")
  }

  const graph = taskGraph(root, ids)
  const nodes = new Map(graph.map((task) => [task.taskId, task]))
  if (nodes.size !== graph.length) throw new Error("duplicate browser graph node")
  const visiting = new Set<string>()
  const visited = new Set<string>()
  function visit(id: string) {
    const node = nodes.get(id)
    if (!node) throw new Error(`missing browser graph node: ${id}`)
    if (visiting.has(id)) throw new Error(`cyclic browser prerequisite: ${id}`)
    if (!visited.has(id)) {
      visiting.add(id)
      for (const dependency of node.dependencies) {
        if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+#build$/.test(dependency)) {
          throw new Error(`invalid browser prerequisite: ${dependency}`)
        }
        visit(dependency)
      }
      visiting.delete(id)
      visited.add(id)
    }
    return node
  }
  const selected = ids.map(visit)
  if (visited.size !== nodes.size) throw new Error("foreign browser graph node")
  const count = Math.min(planner.maxBrowserGroups, selected.length)
  return {
    include: Array.from({ length: count }, (_, id) => {
      const tasks = selected.filter((_, index) => index % count === id)
      return {
        id: id + 1,
        suites: tasks.map(({ taskId }) => taskId.slice(taskPrefix.length)).join(" "),
        prerequisites: [...new Set(tasks.flatMap(({ dependencies }) => dependencies))].sort().join(" "),
      }
    }),
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const [base, head] = args
  if (args.length !== 2 || base === undefined || head === undefined || args.some((arg) => arg.startsWith("-"))) {
    console.error("usage: browser-plan.ts <base> <head>")
    process.exitCode = 2
  } else {
    console.log(JSON.stringify(browserPlan(process.cwd(), base, head)))
  }
}
