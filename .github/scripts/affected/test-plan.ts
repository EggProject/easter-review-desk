import { browserPlan } from "./browser-plan.ts"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { checks } from "../config.ts"
import type { CommitRange } from "./git-range.mts"
import { readHyperWorkspaces, selectedFiles } from "./test-files.ts"
import { affectedTasks, taskGraph } from "./turbo-tasks.ts"

export async function testPlan(root: string, range: CommitRange, changes: string[], separatePlanner: boolean) {
  const files = await selectedFiles(root, range, changes, separatePlanner)
  const owners = new Set(files.map(entry => entry.owner))
  const affected = owners.delete(checks.affected)
  // Ask Turbo for independent gates without pulling in prerequisites of discarded test tasks.
  const tasks = new Set(affectedTasks(root, range.base, range.head, ["build", "lint", "typecheck"])
    .map(task => task.taskId))
  if (existsSync(join(root, "scripts/browser/prebuild.ts"))) {
    const groups = browserPlan(root, range.base, range.head).include
    const producers = new Set(groups.flatMap(group => group.prerequisites.split(" ").filter(Boolean)))
    if (producers.size) {
      for (const task of taskGraph(root, [...producers])) tasks.add(task.taskId)
    }
  }
  if (owners.size) {
    for (const task of taskGraph(root, [...owners])) tasks.add(task.taskId)
    for (const id of owners) if (!tasks.has(id)) throw new Error("Missing test task " + id)
  }
  // Keep the full graph for dependency resolution. Only Review Desk runs its own gates.
  const hyperWorkspaces = await readHyperWorkspaces()
  const projectTasks = [...tasks].filter(id => !hyperWorkspaces.has(id.split("#")[0] ?? ""))
  return { tasks: projectTasks.sort((a, b) => a.localeCompare(b)), affected, files }
}
