import { execFileSync } from "node:child_process"
import { readFileSync, realpathSync } from "node:fs"
import { join } from "node:path"
import { readPlan, readSelection, record } from "../commits/local-ci-plan.ts"
import { ci, planner } from "../config.ts"
import { partition, runGates } from "./hosted.ts"

type Selection = ReturnType<typeof readSelection>

// The same groups as on GitHub, because the test files of a call are part of the key of a test task.
// Turbo never uploads a task with cache: false, and the root checks are not Turbo tasks.
export function shareableGroups(selection: Selection, graph: unknown): Selection[] {
  if (!record(graph) || !record(graph.tasks)) throw new Error(planner.graph + " has no task list")
  const definitions = graph.tasks
  const tasks = selection.tasks.filter(id => {
    const definition = definitions[id]
    return !record(definition) || definition.cache !== false
  })
  const { build, groups } = partition({ ...selection, tasks, checks: [] })
  return [build, ...groups]
}

if (import.meta.main) {
  const root = realpathSync(process.cwd())
  const read = (command: string, ...args: string[]) =>
    execFileSync(command, args, { encoding: "utf8", maxBuffer: planner.maxBufferBytes, stdio: ["ignore", "pipe", "inherit"] }).trimEnd()
  const manifest: unknown = JSON.parse(readFileSync(join(root, planner.manifest), "utf8"))
  const node = record(manifest) && record(manifest.engines) ? manifest.engines.node : undefined
  // The key names the version of the manifest, so a result of another version would be stored under a false key.
  if (read("node", "--version") !== "v" + String(node)) throw new Error(`Run this with Node ${String(node)}, for example through mise`)
  if (read("git", "status", "--porcelain")) throw new Error("Commit the changes first, because the selection compares commits")
  const head = read("git", "rev-parse", "HEAD")
  const base = read("git", "merge-base", "refs/remotes/origin/main", head)
  const select = join(ci.controller.scripts, "affected/select.ts")
  const plan = readPlan(read(ci.root.bun, "run", select, planner.planFlag, base, head))
  if (plan.install) {
    const selection = readSelection(read(ci.root.bun, "run", select, planner.selectionFlag, base, head), plan.checks, base, head)
    // Turbo does not upload a result that it finds in the local cache, so only the remote cache is asked.
    const run = (command: string, args: string[], environment: Record<string, string>) => {
      execFileSync(command, args, { stdio: "inherit", env: { ...process.env, CI: "true", TURBO_CACHE: "remote:rw",
        [planner.baseVariable]: base, [planner.headVariable]: head, ...environment } })
    }
    for (const group of shareableGroups(selection, JSON.parse(readFileSync(join(root, planner.graph), "utf8")))) runGates(root, group, run)
    run(ci.root.bun, ["run", join(ci.controller.scripts, "check/task-inputs.ts")], {})
  }
}
