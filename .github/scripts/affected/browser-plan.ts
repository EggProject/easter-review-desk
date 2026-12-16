import { readFileSync } from "node:fs"
import { join } from "node:path"
import { validateRange } from "./git-range.ts"
import { affectedTasks } from "./turbo-tasks.ts"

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
  const selected = affectedTasks(root, base, head, names)
    .filter(({ taskId }) => taskId.startsWith(taskPrefix))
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
  const [base, head] = process.argv.slice(2)
  console.log(JSON.stringify(browserPlan(process.cwd(), base ?? "", head ?? "")))
}
