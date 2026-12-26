import { execFileSync } from "node:child_process"
import { readFileSync, realpathSync, rmSync } from "node:fs"
import { join } from "node:path"
import { readPlan, readSelection, record } from "../commits/local-ci-plan.ts"
import { ci, planner } from "../config.ts"
import { partition, runGates } from "./hosted.ts"

type Selection = ReturnType<typeof readSelection>
type Read = (command: string, ...args: string[]) => string
type Run = (command: string, args: string[], environment: Record<string, string>) => void

// Turbo ends with success when it cannot upload, so a missing setting would share nothing without a failure.
const remoteSettings = ["TURBO_API", "TURBO_TEAM", "TURBO_TOKEN", "TURBO_REMOTE_CACHE_SIGNATURE_KEY"]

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

export function shareResults(root: string, environment: Readonly<Record<string, string | undefined>>, read: Read, run: Run) {
  const missing = remoteSettings.filter(name => !environment[name])
  if (missing.length) throw new Error("Set the remote cache settings first: " + missing.join(" "))
  const manifest: unknown = JSON.parse(readFileSync(join(root, planner.manifest), "utf8"))
  const node = record(manifest) && record(manifest.engines) ? manifest.engines.node : undefined
  const bun = record(manifest) ? String(manifest.packageManager).replace("bun@", "") : undefined
  // The key names the versions of the manifest, so a result of another version would be stored under a false key.
  if (read("node", "--version") !== "v" + String(node)) throw new Error(`Run this with Node ${String(node)}, for example through mise`)
  if (read(ci.root.bun, "--version") !== bun) throw new Error(`Run this with Bun ${String(bun)}, for example through mise`)
  if (read("git", "status", "--porcelain")) throw new Error("Commit the changes first, because the selection compares commits")
  const head = read("git", "rev-parse", "HEAD")
  const base = read("git", "merge-base", "refs/remotes/origin/main", head)
  const select = join(ci.controller.scripts, "affected/select.ts")
  const plan = readPlan(read(ci.root.bun, "run", select, planner.planFlag, base, head))
  if (!plan.install) return
  // The key names the lockfile, so the installation has to be the one of the lockfile.
  run(ci.root.bun, ["install", "--frozen-lockfile"], {})
  const selection = readSelection(read(ci.root.bun, "run", select, planner.selectionFlag, base, head), plan.checks, base, head)
  // A GitHub job starts without summaries, and the inputs check reads every one that it finds.
  rmSync(join(root, ".turbo/runs"), { recursive: true, force: true })
  // Turbo does not upload a result that it finds in the local cache, so only the remote cache is asked.
  const turbo: Run = (command, args, overrides) => run(command, args, { CI: "true", TURBO_CACHE: "remote:rw",
    [planner.baseVariable]: base, [planner.headVariable]: head, ...overrides })
  for (const group of shareableGroups(selection, JSON.parse(readFileSync(join(root, planner.graph), "utf8")))) runGates(root, group, turbo)
  run(ci.root.bun, ["run", join(ci.controller.scripts, "check/task-inputs.ts")], {})
}

if (import.meta.main) {
  const read: Read = (command, ...args) =>
    execFileSync(command, args, { encoding: "utf8", maxBuffer: planner.maxBufferBytes, stdio: ["ignore", "pipe", "inherit"] }).trimEnd()
  const run: Run = (command, args, environment) => {
    execFileSync(command, args, { stdio: "inherit", env: { ...process.env, ...environment } })
  }
  shareResults(realpathSync(process.cwd()), process.env, read, run)
}
