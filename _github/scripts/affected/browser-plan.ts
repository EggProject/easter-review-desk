import { readFileSync } from "node:fs"
import { join } from "node:path"
import { validateRange } from "./git-range.mts"
import { affectedTasks, taskGraph } from "./turbo-tasks.ts"

const taskPrefix = "@easter-review-desk-mcp/test-kit#browser:"
const maxGroups = 16

interface BrowserGroup {
  readonly id: number
  readonly suites: string
  readonly prerequisites: string
}

export function browserPlan(root: string, base: string, head: string): { include: BrowserGroup[] } {
  validateRange(root, { base, head })
  const config: unknown = JSON.parse(readFileSync(join(root, "turbo.json"), "utf8"))
  if (typeof config !== "object" || config === null || !("tasks" in config)
    || typeof config.tasks !== "object" || config.tasks === null) {
    throw new Error("turbo.json has no task list")
  }
  const names = Object.keys(config.tasks).filter((name) => name.startsWith(taskPrefix)).sort()
  if (names.length === 0 || names.some((name) => !/^[a-z0-9][a-z0-9-]*$/.test(name.slice(taskPrefix.length)))) {
    throw new Error("turbo.json has invalid browser task names")
  }
  // Build prerequisites may have wider inputs than the browser tests that consume their output.
  const affected = new Set(affectedTasks(root, base, head, names, true).map(({ taskId }) => taskId))
  if (affected.size === 0) return { include: [] }

  const selected = taskGraph(root, [...affected])
    .filter(({ taskId }) => affected.has(taskId))
    .sort((left, right) => left.taskId.localeCompare(right.taskId))
  const count = Math.min(maxGroups, selected.length)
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
