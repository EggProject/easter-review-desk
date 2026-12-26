import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { browserImage } from "../../../scripts/browser/index.ts"
import { browserPlan, taskPrefix } from "../affected/browser-plan.ts"
import { readPlan, readSelection, record } from "../commits/local-ci-plan.ts"
import { ci, planner } from "../config.ts"
import { cachedTasks, partition, runGates, sharedPlatform, verifySharedSuite } from "./hosted.ts"

type Selection = ReturnType<typeof readSelection>
type Read = (command: string, ...args: string[]) => string
type Run = (command: string, args: string[], environment: Record<string, string>) => void

// Turbo ends with success when it cannot upload, so a missing setting would share nothing without a failure.
const remoteSettings = ["TURBO_API", "TURBO_TEAM", "TURBO_TOKEN", "TURBO_REMOTE_CACHE_SIGNATURE_KEY"]

// The same groups as on GitHub, because the test files of a call are part of the key of a test task.
// Turbo never uploads a task with cache: false.
export function shareableGroups(selection: Selection, graph: unknown): Selection[] {
  const { build, groups } = partition({ ...selection, tasks: cachedTasks(graph, selection.tasks) })
  return [build, ...groups]
}

// Runs the browser suites one after another, because each of them links its pages into the same folder.
// Returns the suites without a shared result. GitHub runs those in their own jobs.
export function shareBrowsers(root: string, suites: readonly string[], read: Read, run: Run): string[] {
  if (!suites.length) return []
  // The producer never writes into the folder of an earlier commit.
  rmSync(join(root, "packages/test-kit/dist/browser"), { recursive: true, force: true })
  const folder = mkdtempSync(join(tmpdir(), "review-desk-share-"))
  let image = ""
  try {
    // The image of the suites downloads this Bun version itself, which a build machine behind a proxy cannot do in a container.
    const dockerfile = join(folder, "Dockerfile")
    writeFileSync(dockerfile, `FROM ${browserImage}\nCOPY --chmod=0755 ${basename(process.execPath)} /usr/local/bin/bun\n`)
    image = read("docker", "build", "--quiet", "--platform", sharedPlatform.REVIEW_DESK_VERIFIED_INSTALL, "--file", dockerfile, dirname(process.execPath))
    const runs = join(root, ".turbo/runs")
    const before = existsSync(runs) ? readdirSync(runs) : []
    let failure: unknown
    try {
      run(ci.bunx, ["turbo", "run", ...suites.map(suite => taskPrefix + suite), "--concurrency=1", "--continue=dependencies-successful", "--summarize"],
        { ...sharedPlatform, REVIEW_DESK_BROWSER_IMAGE_ID: image })
    } catch (error) {
      failure = error
    }
    const summary = readdirSync(runs).find(name => name.endsWith(".json") && !before.includes(name))
    if (!summary) throw new Error("Expected a new Turbo summary", { cause: failure })
    const passed = passedTasks(JSON.parse(readFileSync(join(runs, summary), "utf8")))
    return suites.filter(suite => {
      if (!passed.has(taskPrefix + suite)) return true
      try {
        verifySharedSuite(root, suite)
        return false
      } catch (error) {
        console.error(`GitHub will not accept the result of ${suite}:`, String(error))
        return true
      }
    })
  } finally {
    if (image) run("docker", ["image", "rm", image], {})
    rmSync(folder, { recursive: true, force: true })
  }
}

function passedTasks(summary: unknown) {
  const tasks: readonly unknown[] = record(summary) && Array.isArray(summary.tasks) ? summary.tasks : []
  return new Set(tasks.filter(record).filter(task => record(task.execution) && task.execution.exitCode === 0).map(task => task.taskId))
}

export function shareResults(root: string, environment: Readonly<Record<string, string | undefined>>, read: Read, run: Run,
  plannedSuites = (base: string, head: string) => browserPlan(root, base, head).include.flatMap(group => group.suites.split(" "))) {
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
  const graph: unknown = JSON.parse(readFileSync(join(root, planner.graph), "utf8"))
  for (const group of shareableGroups(selection, graph)) runGates(root, group, turbo)
  run(ci.root.bun, ["run", join(ci.controller.scripts, "check/task-inputs.ts")], {})
  const planned = plannedSuites(base, head)
  const suites = cachedTasks(graph, planned.map(suite => taskPrefix + suite)).map(id => id.slice(taskPrefix.length))
  const failed = shareBrowsers(root, suites, read, turbo)
  const left = planned.filter(suite => !suites.includes(suite))
  if (left.length) console.log("GitHub always runs these browser suites itself:", left.join(" "))
  if (failed.length) throw new Error("These browser suites failed here, so GitHub runs them in their own jobs: " + failed.join(" "))
}

if (import.meta.main) {
  const read: Read = (command, ...args) =>
    execFileSync(command, args, { encoding: "utf8", maxBuffer: planner.maxBufferBytes, stdio: ["ignore", "pipe", "inherit"] }).trimEnd()
  const run: Run = (command, args, environment) => {
    execFileSync(command, args, { stdio: "inherit", env: { ...process.env, ...environment } })
  }
  shareResults(realpathSync(process.cwd()), process.env, read, run)
}
