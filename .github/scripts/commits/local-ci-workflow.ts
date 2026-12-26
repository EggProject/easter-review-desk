import { prepareTests, testEnvironment } from "../affected/vitest-plan.ts"
import { ci, controller as policy } from "../config.ts"
import { createHash, randomUUID } from "node:crypto"
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, isAbsolute, join, normalize, sep } from "node:path"
import type { RootCheckId } from "../affected/root-checks.ts"
import {
  CheckFailed, bounded, digest, materialize, Registry, treeManifest, VerificationFailed,
  type Execution, type Job, type Manifest, type Worker,
} from "./local-ci-execution.ts"
import {
  readBrowserResults, readBrowserMatrix, readGraph, readPlan, readFreshSummary, readSelection, record, strings, verifyTests, type TestFile, taskKind,
  type BrowserGroup, type TurboGraph, type TurboSummary, type TurboTask,
} from "./local-ci-plan.ts"

export const reviewedWorkflow = {
  path: policy.workflow,
  scripts: policy.scripts,
  sha256: "5136057c3dc69c4f52ca3a5947222c2e50317163fa4c02ce0ad786e142f917f5",
} as const

const forbiddenWorkflowPath = policy.legacyWorkflow
type ReviewedWorkflow = typeof reviewedWorkflow

export async function discoverWorkflow(
  git: (step: string, ...args: string[]) => Promise<string>, head: string,
): Promise<ReviewedWorkflow> {
  const tree = await git("inspect candidate workflows", "ls-tree", "-z", head, "--",
    forbiddenWorkflowPath, reviewedWorkflow.path)
  return selectWorkflow(tree)
}

export function selectWorkflow(tree: string): ReviewedWorkflow {
  if (tree === "") throw new Error(`candidate is missing ${reviewedWorkflow.path}`)
  const entries = tree.split("\0")
  if (entries.pop() !== "") throw new Error("malformed candidate workflow tree output")
  if (entries.some((entry) => entry.endsWith(`\t${forbiddenWorkflowPath}`))) {
    throw new Error(`candidate contains forbidden legacy CI workflow ${forbiddenWorkflowPath}`)
  }
  const [entry, ...others] = entries
  if (others.length) throw new Error("candidate has multiple workflow entries; expected exactly one reviewed workflow path")

  const [, mode, kind, path] = /^(\d{6}) (blob|tree|commit) [0-9a-f]{40}\t([^\n]+)$/u.exec(entry ?? "") ?? []
  if (path !== reviewedWorkflow.path) throw new Error("malformed candidate workflow tree entry")
  if (kind !== "blob" || (mode !== "100644" && mode !== "100755")) {
    throw new Error(`${reviewedWorkflow.path} must be a tracked regular file`)
  }
  return reviewedWorkflow
}

export function verifyWorkflow(workflow: ReviewedWorkflow, contents: string): ReviewedWorkflow {
  if (createHash("sha256").update(contents).digest("hex") !== workflow.sha256) {
    throw new Error(`${workflow.path} differs from the reviewed workflow; review the candidate before merging`)
  }
  return workflow
}

const workflowText = readFileSync(new URL("../../workflows/ci.yml", import.meta.url), "utf8")
const nodeVersion = /^\s*node-version: '(\d+\.\d+\.\d+)'$/mu.exec(workflowText)?.[1]
if (!nodeVersion) throw new Error("Missing reviewed Node version")
const commitlintImage = "commitlint/commitlint:21.3.0@sha256:62fd292ea9765218ae76b2db37d61d58b97ed11f1e15bc75d5419376e051ac5a"
const browserOutput = ["--trace", "retain-on-failure", "--output", "/repo/browser-results/raw"] as const
const excludedCapture = "(^| )ci-browser-smoke/extension\\.SPEC\\.ts the headed MV3 worker captures the reference colours and returns the request ID$"
const themeScreens = "theme-screens"
const browserTask = (suite: string) => `@easter-review-desk/test-kit#browser:${suite}`
// The browser launcher installs the Linux packages next to the host ones off Linux, so one install serves both sides.
const installFlags = process.platform === "linux" ? []
  : ["--os=linux", `--os=${process.platform}`, "--cpu=arm64", "--cpu=x64"]
export interface BrowserImageStep {
  readonly prepare: readonly [string, ...string[]]
  readonly identity: readonly string[]
  readonly variable: string
}

export const browserImageStep: BrowserImageStep = {
  prepare: ["bun", "-e", 'import { prepareBrowserImage } from "./scripts/browser/index.ts"; console.log(prepareBrowserImage())'],
  identity: ["scripts/browser/index.ts", "scripts/browser/docker-resources.ts"],
  variable: "REVIEW_DESK_BROWSER_IMAGE_ID",
}

export interface WorkflowInputs {
  readonly head: string
  readonly target: string
  readonly main: string
  readonly comparison: string
  readonly workflow: ReviewedWorkflow
}

interface Snapshot {
  readonly path: string
  readonly manifest?: Manifest
}

interface BuildOutput {
  readonly path: string
  readonly outputs: readonly string[]
  readonly manifest: Manifest
}

function fileDigest(path: string): string | undefined {
  return existsSync(path) ? digest(readFileSync(path).toString("base64")) : undefined
}

function outputFolders(task: TurboTask): readonly string[] | undefined {
  const folders: string[] = []
  for (const output of task.outputs) {
    // Turbo lists its own task log under .turbo, and no consumer reads it as a build output.
    if (output.startsWith(".turbo/")) continue
    const folder = /^([^*?!{}[\]]+)\/\*\*$/u.exec(output)?.[1]
    if (folder === undefined || isAbsolute(folder) || normalize(folder).startsWith("..")) return undefined
    folders.push(join(task.directory, normalize(folder)))
  }
  if (isAbsolute(task.directory) || normalize(task.directory).startsWith("..")) return undefined
  return folders.sort()
}

// The trusted list is a minimum. A candidate may register more files in the same change that adds them.
function candidateThemeScreenFiles(root: string) {
  const settings: unknown = JSON.parse(readFileSync(join(root, policy.scripts, "config.json"), "utf8"))
  const files = record(settings) && record(settings.controller) ? settings.controller.themeScreenFiles : undefined
  if (!strings(files) || new Set(files).size !== files.length || policy.themeScreenFiles.some(file => !files.includes(file))) {
    throw new CheckFailed("Invalid theme-screens file list")
  }
  return new Set(files.map(file => themeScreens + "/" + file))
}

function verifyThemeScreenFiles(expected: ReadonlySet<string>, files: ReadonlySet<string>, source: string) {
  const missing = [...expected].filter(file => !files.has(file))
  const extra = [...files].filter(file => !expected.has(file))
  if (missing.length || extra.length) {
    throw new CheckFailed(`theme-screens files differ in ${source}: ${JSON.stringify({ missing, extra })}`)
  }
}

export async function executeWorkflow(execution: Execution, worker: Worker, staging: string, inputs: WorkflowInputs,
  image: BrowserImageStep = browserImageStep, browserSlots = policy.browserSlots,
  themeScreenShards = ci.planner.themeScreenShards) {
  const { head, target, main, comparison, workflow: { scripts } } = inputs
  const select = `${scripts}/affected/select.ts`
  const check = `${scripts}/commits/check.mts`
  const registry = new Registry<{ checkout: Snapshot; install: Snapshot; image: string; build: BuildOutput }>()
  const store = join(worker.folder, "registry")
  const run = (step: string, job: Job, cwd: string, argv: readonly [string, ...string[]], env?: Record<string, string>) =>
    execution.run(step, cwd, argv, { job, env })
  const validate = (step: string, job: Job, cwd: string, argv: readonly [string, ...string[]], env?: Record<string, string>) =>
    execution.run(step, cwd, argv, { job, env, validation: true })

  async function verifyCheckout(step: string, job: Job, cwd: string): Promise<void> {
    const [sha, ref, tree] = (await run(`${step} revisions`, job, cwd,
      ["git", "rev-parse", "HEAD", "refs/remotes/origin/main", "HEAD^{tree}"])).trimEnd().split("\n")
    const status = await run(`${step} cleanliness`, job, cwd, ["git", "status", "--porcelain", policy.clean, "--branch"])
    if (sha !== head || ref !== main || !/^[0-9a-f]{40}$/u.test(tree ?? "") || status !== "## HEAD (no branch)\n") {
      throw new VerificationFailed(`${step} checkout is dirty, attached or has the wrong revisions`)
    }
  }

  const checkoutJob = worker.job("checkout")
  const checkoutIdentity = { head, main, comparison }
  const checkoutKey = registry.key("checkout", checkoutIdentity)
  const pristine = () => registry.use("checkout", checkoutIdentity, async (key): Promise<Snapshot> => {
    const path = join(store, key)
    await run("checkout clone", checkoutJob, worker.folder, ["git", "clone", "--no-local", "--no-checkout", "--template=", staging, path])
    await run("checkout main ref", checkoutJob, path, ["git", "update-ref", "refs/remotes/origin/main", main])
    await run("checkout detach", checkoutJob, path, ["git", "checkout", "--detach", head])
    await verifyCheckout("checkout", checkoutJob, path)
    return { path }
  }, (snapshot) => Promise.resolve(snapshot))

  function installManifest(root: string): Manifest {
    const manifest: unknown = JSON.parse(readFileSync(join(root, ci.planner.manifest), "utf8"))
    const workspaces = typeof manifest === "object" && manifest !== null && "workspaces" in manifest &&
      Array.isArray(manifest.workspaces) ? manifest.workspaces.filter((entry) => typeof entry === "string") : []
    return treeManifest(root, ["node_modules", ...workspaces.map((folder) => join(folder, "node_modules"))], true)
  }

  function installIdentity(root: string, bun: string, node: string): unknown {
    const manifest: unknown = JSON.parse(readFileSync(join(root, ci.planner.manifest), "utf8"))
    const workspaces = typeof manifest === "object" && manifest !== null && "workspaces" in manifest &&
      Array.isArray(manifest.workspaces) ? manifest.workspaces : []
    if (!workspaces.every((entry) => typeof entry === "string" && !/[*?[\]{}!]/u.test(entry))) return undefined
    const files = [ci.planner.manifest, ci.planner.lockfile, "bun.lockb", "bunfig.toml", ".npmrc",
      ...workspaces.map((folder: string) => join(folder, ci.planner.manifest))]
    return {
      checkout: checkoutKey, files: Object.fromEntries(files.map((file) => [file, fileDigest(join(root, file)) ?? null])),
      patches: existsSync(join(root, "patches")) ? treeManifest(root, ["patches"], true).digest : null,
      flags: installFlags, bun, node, platform: process.platform, arch: process.arch,
    }
  }

  async function workspace(job: Job, install?: { readonly bun: string; readonly node: string }): Promise<string> {
    const source = await pristine()
    if (install === undefined) {
      materialize(source.path, job.checkout)
      await verifyCheckout(job.name, job, job.checkout)
      registry.materialized("checkout")
      return job.checkout
    }
    return await registry.use("install", installIdentity(source.path, install.bun, install.node), async (key): Promise<Snapshot> => {
      const installJob = worker.job(`install-for-${job.name}`)
      const path = join(store, key)
      materialize(source.path, path)
      await verifyCheckout(`${installJob.name} source`, installJob, path)
      await run(`${job.name} install`, installJob, path, ["bun", "install", policy.frozen, ...installFlags])
      await verifyCheckout(`${installJob.name} result`, installJob, path)
      return { path, manifest: installManifest(path) }
    }, async (snapshot, fresh) => {
      // Production just recorded the source digest. Recheck it on reuse and verify every copy.
      if (!fresh && installManifest(snapshot.path).digest !== snapshot.manifest?.digest) {
        throw new VerificationFailed("the verified install changed after production")
      }
      materialize(snapshot.path, job.checkout)
      await verifyCheckout(job.name, job, job.checkout)
      if (installManifest(job.checkout).digest !== snapshot.manifest?.digest) {
        throw new VerificationFailed(`${job.name} dependency tree differs from the verified install`)
      }
      registry.materialized("install")
      return job.checkout
    }, [checkoutKey])
  }

  const configs = join(worker.folder, randomUUID())

  async function turbo(step: string, job: Job, cwd: string, ids: readonly string[], env?: Record<string, string>): Promise<TurboSummary> {
    const runs = join(cwd, ".turbo/runs")
    const before = new Set(existsSync(runs) ? readdirSync(runs) : [])
    // Explicit IDs with --only run exactly the planned closure, and write-only caching keeps unverified cache hits out.
    await validate(step, job, cwd, ["bunx", "turbo", "run", ...ids, "--only", "--cache=local:w", "--summarize"], env)
    const created = existsSync(runs) ? readdirSync(runs).filter((name) => name.endsWith(".json") && !before.has(name)) : []
    const [summary] = created
    if (summary === undefined || created.length !== 1) throw new Error(`${step} did not write exactly one Turbo run summary`)
    return readFreshSummary(readFileSync(join(runs, summary), "utf8"), ids)
  }

  function buildIdentity(tasks: readonly TurboTask[], turboVersion: string, install: string | undefined, id: string): unknown {
    if (install === undefined) return undefined
    const task = tasks.find(({ taskId }) => taskId === id)
    const folders = task && outputFolders(task)
    const dependencies = task?.dependencies.map((dependency) => buildIdentity(tasks, turboVersion, install, dependency))
    return task === undefined || folders === undefined || dependencies?.includes(undefined) ? undefined : {
      install, taskId: id, hash: task.hash, outputs: folders, turboVersion, platform: process.platform, arch: process.arch,
      dependencies: dependencies?.map((dependency) => registry.key("build", dependency)),
    }
  }

  function capture(cwd: string, key: string, folders: readonly string[]): BuildOutput {
    const path = join(store, key)
    for (const folder of folders) {
      if (!existsSync(join(cwd, folder))) throw new VerificationFailed(`missing required build output ${folder}`)
      materialize(join(cwd, folder), join(path, folder))
    }
    const manifest = treeManifest(cwd, folders, true)
    if (treeManifest(path, folders, true).digest !== manifest.digest) throw new VerificationFailed(`build output copy of ${key} differs`)
    return { path, outputs: folders, manifest }
  }

  function publish(summary: TurboSummary, cwd: string, install: string | undefined): void {
    for (const task of summary.tasks) {
      const identity = buildIdentity(summary.tasks, summary.turboVersion, install, task.taskId)
      if (identity === undefined || registry.has("build", identity)) continue
      const claim = registry.claim("build", identity, install === undefined ? [] : [install])
      try {
        claim.resolve(capture(cwd, claim.key, outputFolders(task) ?? []))
      } catch (error) {
        claim.reject(error)
        throw error
      }
    }
  }

  function closure(graph: TurboGraph, ids: readonly string[]): readonly TurboTask[] {
    const wanted = new Set<string>()
    const visit = (id: string) => {
      if (wanted.has(id)) return
      wanted.add(id)
      for (const dependency of graph.tasks.find(({ taskId }) => taskId === id)?.dependencies ?? []) visit(dependency)
    }
    ids.forEach(visit)
    return graph.tasks.filter(({ taskId }) => wanted.has(taskId))
  }

  async function prerequisites(job: Job, cwd: string, graph: TurboGraph, ids: readonly string[], install: string | undefined): Promise<void> {
    if (!ids.length) {
      execution.skip(`${job.name} prerequisites`, "the browser job has no build prerequisites")
      return
    }
    const tasks = closure(graph, ids)
    const identities = new Map(tasks.map(({ taskId }) => [taskId, buildIdentity(graph.tasks, graph.turboVersion, install, taskId)]))
    const produced = tasks.filter(({ taskId }) => {
      const identity = identities.get(taskId)
      return identity === undefined || !registry.has("build", identity)
    })
    registry.counts.build.bypassed += produced.filter(({ taskId }) => identities.get(taskId) === undefined).length
    const claims = new Map(produced.flatMap(({ taskId }) => {
      const identity = identities.get(taskId)
      return identity === undefined ? [] : [[taskId, registry.claim("build", identity, install === undefined ? [] : [install])] as const]
    }))
    try {
      for (const task of tasks.filter((item) => !produced.includes(item))) {
        const identity = identities.get(task.taskId)
        const key = registry.key("build", identity)
        const output = await registry.get("build", identity)
        const intact = treeManifest(output.path, output.outputs, true).digest === output.manifest.digest
        if (intact) for (const folder of output.outputs) materialize(join(output.path, folder), join(cwd, folder))
        if (intact && treeManifest(cwd, output.outputs, true).digest === output.manifest.digest) {
          registry.materialized("build")
          continue
        }
        registry.reject("build", key)
        produced.push(task)
        if (!registry.has("build", identity)) claims.set(task.taskId, registry.claim("build", identity, install === undefined ? [] : [install]))
      }
      if (!produced.length) {
        execution.skip(`${job.name} prerequisites`, "every prerequisite output was reused from a verified build")
        return
      }
      const summary = await turbo(`${job.name} prerequisites`, job, cwd, produced.map(({ taskId }) => taskId).sort())
      for (const [taskId, claim] of claims) {
        const task = summary.tasks.find((item) => item.taskId === taskId)
        claim.resolve(capture(cwd, claim.key, task === undefined ? [] : outputFolders(task) ?? []))
        claims.delete(taskId)
      }
    } finally {
      for (const claim of claims.values()) claim.reject(new Error(`${job.name} did not produce its claimed build output`))
    }
  }

  const planJob = worker.job("plan")
  const planDir = await workspace(planJob)
  const bunVersion = (await run("Bun version", planJob, planDir, ["bun", "--version"])).trim()
  const plan = readPlan(await run("affected plan", planJob, planDir, ["bun", "run", select, "--plan", comparison, head]))
  if (!plan.install) execution.skip("dependency install and browser planner", "the plan does not require dependencies")

  const failures: unknown[] = []
  const turboGates = ["test", "typecheck", "lint"]
  let node: string | undefined
  let tasks: readonly string[] = []
  let groups: readonly BrowserGroup[] = []
  let expectedThemeFiles = new Set<string>()
  let install: string | undefined
  let installed = false
  const summaries = new Map<string, TurboSummary>()
  let files: readonly TestFile[] = []
  let checks: readonly RootCheckId[] = []
  const executed: string[] = []
  const gatesJob = worker.job("gates")

  function gateName(ids: readonly string[]) {
    return "gates " + [...new Set(ids.map(taskKind))].sort().join(" ")
  }

  async function finishGates(gates: string) {
    // One Turbo graph lets independent checks run together and produces one
    // unambiguous summary in .turbo/runs for the whole non-build closure.
    const ids = tasks.filter(id => turboGates.includes(taskKind(id)))
    function prepare(owner: string) {
      const expected = files.filter(item => item.owner === owner).map(item => item.file)
      const tests = prepareTests(gates, configs, expected)
      return {
        tests,
        verify() {
          for (const { output, files: planned } of tests.runs) {
            const report: unknown = JSON.parse(readFileSync(output, "utf8"))
            verifyTests(report, realpathSync(gates), planned)
          }
          executed.push(...expected)
        },
      }
    }
    if (ids.length) {
      const prepared = ids.filter(id => taskKind(id) === "test").map(prepare)
      const step = gateName(ids)
      const env = prepared.length ? testEnvironment(configs, prepared.map(({ tests }) => tests)) : undefined
      summaries.set(step, await turbo(step, gatesJob, gates, ids, env))
      for (const { verify } of prepared) verify()
    }
    if (checks.length) {
      const prepared = checks.includes(ci.checks.affected) ? prepare(ci.checks.affected) : undefined
      await validate("root checks", gatesJob, gates, ["bun", "run", `${scripts}/check/run.ts`, ...checks],
        prepared ? testEnvironment(configs, [prepared.tests]) : undefined)
      prepared?.verify()
    } else execution.skip("root checks", "the affected root-check list is empty")
    execution.log("Verified Vitest files " + JSON.stringify(executed) + "\n")
  }

  let remaining: Promise<void> | undefined
  try {
    let gates: string
    if (plan.install) {
      node = (await run("Node version", planJob, planDir, ["node", "--version"])).trim()
      if (node !== `v${nodeVersion}`) throw new Error(`local CI requires Node ${nodeVersion}`)
      const tools = { bun: bunVersion, node }
      const identity = installIdentity((await pristine()).path, bunVersion, node)
      install = identity === undefined ? undefined : registry.key("install", identity)
      gates = await workspace(gatesJob, tools)
      installed = true
      const matrix = readBrowserMatrix(
        await run("browser matrix", gatesJob, gates, ["bun", "run", `${scripts}/affected/browser-plan.ts`, comparison, head]),
      )
      if (matrix.some(group => group.suites.includes(themeScreens))) {
        const root = (await pristine()).path
        expectedThemeFiles = candidateThemeScreenFiles(root)
        const directory = join(root, ci.root.testKit, "browser", themeScreens)
        const sources = readdirSync(directory, { recursive: true, encoding: "utf8" })
          .filter(file => /\.(?:spec|test)\.[cm]?[jt]sx?$/iu.test(file) && lstatSync(join(directory, file)).isFile())
        verifyThemeScreenFiles(expectedThemeFiles, new Set(sources.map(file => themeScreens + "/" + file)), "checkout")
      }
      groups = matrix
      execution.log(`Validated plan: ${JSON.stringify({ ...plan, groups })}\n`)
      await validate("commit check", gatesJob, gates, ["node", check, target, head])
    } else {
      gates = await workspace(gatesJob)
      execution.log(`Validated plan: ${JSON.stringify({ ...plan, groups })}\n`)
      const endpoint = await worker.requireDocker(execution, gatesJob)
      const { uid, gid } = statSync(gates)
      await validate("commit check", gatesJob, gates, ["docker", "run", "--rm", "--network", "none", "--user", [uid, gid].join(":"),
        "-v", `${gates}:/repo:ro`, "-w", "/repo", "-e", "CI=true", "-e", "COMMITLINT_BIN=commitlint",
        "--entrypoint", "node", commitlintImage, "--experimental-strip-types", check, target, head], endpoint)
    }

    if (plan.install) {
      const selection = readSelection(await run("affected tasks", gatesJob, gates, ["bun", "run", select, ci.planner.selectionFlag, comparison, head],
        { TURBO_SCM_BASE: comparison, TURBO_SCM_HEAD: head }), plan.checks, comparison, head)
      ;({ tasks, checks, files } = selection)
      execution.log("Test selection " + JSON.stringify({ comparison, head, ...selection }) + "\n")
    }
    if (tasks.length === 0) execution.skip("affected Turbo gates", "the affected task list is empty")
    const builds = tasks.filter((id) => taskKind(id) === "build")
    if (builds.length) {
      const summary = await turbo("gates build", gatesJob, gates, builds)
      summaries.set("build", summary)
      publish(summary, gates, install)
    }
    // Browser workspaces can now consume verified copies while the gates checkout runs its remaining checks.
    remaining = finishGates(gates).catch((error: unknown) => { failures.push(error) })
  } catch (error) {
    failures.push(error)
  }

  const releaseImages: (() => Promise<void>)[] = []
  async function browserImage(job: Job, cwd: string, endpoint: Record<string, string>): Promise<Record<string, string>> {
    const targetPlatform = process.arch === "arm64" ? "linux/arm64" : "linux/amd64"
    const files = image.identity.map((file) => {
      const hash = fileDigest(join(cwd, file))
      if (!hash) throw new VerificationFailed("missing browser image input")
      return [file, hash] as const
    })
    const identity = { files: Object.fromEntries(files), endpoint, targetPlatform }
    const id = await registry.use("image", identity, async () => {
      // Choose the tag in the trusted controller. Never delete an ID reported by candidate code.
      const owner = randomUUID()
      const reference = `review-desk-test:${owner}`
      execution.log(`Temporary browser image ${reference}\n`)
      releaseImages.push(async () => {
        const options = { job, env: endpoint, cleanup: true }
        const owned = await execution.run(`${job.name} identify temporary image`, cwd,
          ["docker", "image", "ls", "--quiet", "--filter", `label=review-desk-test=${owner}`, reference], options)
        if (owned.trim()) await execution.run(`${job.name} remove temporary image`, cwd,
          ["docker", "image", "rm", "--no-prune", reference], options)
      })
      const built = (await run(`${job.name} browser image`, job, cwd, image.prepare,
        { ...endpoint, REVIEW_DESK_IMAGE_REFERENCE: reference, REVIEW_DESK_BUILDX_TEMP: tmpdir() })).trim()
      if (!/^sha256:[0-9a-f]{64}$/u.test(built)) throw new VerificationFailed("invalid browser image ID")
      const inspected = (await run(`${job.name} browser image identity`, job, cwd,
        ["docker", "image", "inspect", "--format", "{{.Id}} {{.Os}}/{{.Architecture}}", reference], endpoint)).trim()
      if (inspected !== `${built} ${targetPlatform}`) {
        throw new VerificationFailed("the browser image ID or platform differs from the built image")
      }
      return built
    }, (value) => Promise.resolve(value))
    return { [image.variable]: id, REVIEW_DESK_VERIFIED_INSTALL: targetPlatform }
  }

  const observed: string[] = []
  const filesSeen = new Set<string>()
  const shardIds = new Set<string>()
  const shards = groups.some(({ suites }) => suites.includes(themeScreens))
    ? Array.from({ length: themeScreenShards }, (_, index) => ({
      name: `${themeScreens}-${themeScreenShards - index}`, current: themeScreenShards - index,
      total: themeScreenShards, ids: shardIds, files: filesSeen,
    })) : []
  const slots = shards.length ? policy.themeScreenSlots : browserSlots
  const { host, docker, perJob } = policy.browserWorkers
  let available = Math.min(host, docker)
  let pending = groups.filter(group => group.suites.some(suite => suite !== themeScreens)).length + shards.length
  const share = Math.floor(available / Math.min(slots, Math.max(1, pending)))

  async function browser(job: Job, selected: readonly string[], planned: readonly string[] | undefined,
    full: boolean, shard?: (typeof shards)[number]) {
    try {
      if (!installed) throw new Error("browser jobs need the dependency install")
      const cwd = await workspace(job, { bun: bunVersion, node: node ?? "" })
      const ids = selected.map(browserTask)
      const graph = readGraph(await run(`${job.name} prerequisite graph`, job, cwd,
        ["bunx", "turbo", "run", ...ids, "--dry=json"]), ids)
      // Each suite's own edges decide its builds, so a job never inherits the builds of a sibling it does not run.
      const own = [...new Set(graph.tasks.filter(({ taskId }) => ids.includes(taskId)).flatMap(({ dependencies }) => dependencies))].sort()
      if (own.some((id) => taskKind(id) !== "build") || (planned !== undefined && JSON.stringify(own) !== JSON.stringify(planned))) {
        throw new Error(`${job.name} prerequisites ${planned?.join(" ") ?? ""} differ from the suite graph ${own.join(" ")}`)
      }
      // Verify the original matrix edges before separating the slow suite into isolated jobs.
      const suites = shard ? selected : selected.filter((suite) => suite !== themeScreens)
      if (!suites.length) return
      const needed = graph.tasks.filter(({ taskId }) => suites.some((suite) => browserTask(suite) === taskId))
      await prerequisites(job, cwd, graph, [...new Set(needed.flatMap(({ dependencies }) => dependencies))].sort(), install)
      const [first, ...others] = suites
      if (first === undefined) throw new Error("browser group has no suite")
      const endpoint = await worker.requireDocker(execution, job)
      const report = `browser-results/${randomUUID()}.json`
      const env = { ...endpoint, ...await browserImage(job, cwd, endpoint), REVIEW_DESK_BUILDX_TEMP: tmpdir(),
        PLAYWRIGHT_JSON_OUTPUT_FILE: `/repo/${report}` }
      await run(`${job.name} artifact directory`, job, cwd, ["mkdir", "-p", "browser-results/raw"])
      // Reserve a share for jobs still preparing. The last launch can take released capacity.
      if (!full) pending--
      const workers = Math.min(perJob, full || pending === 0 ? available : share)
      available -= workers
      try {
        const started = Date.now()
        const output = await validate(`${job.name} tests`, job, cwd, ["bun", "run", "browser", first,
          ...others.map((suite) => `browser/${suite}/`), "--update-snapshots=none", ...browserOutput,
          ...(full ? [] : ["--grep-invert", excludedCapture]),
          ...(shard ? ["--fully-parallel", `--shard=${shard.current}/${shard.total}`] : []), `--workers=${workers}`, "--reporter=list,json"], env)
        if (full && !execution.sanitize(output).split("\n").some((line) =>
          /^\s*(?:✓|ok)\s+\d+ (?:browser\/)?ci-browser-smoke\/extension\.SPEC\.ts:\d+:\d+ › the headed MV3 worker captures the reference colours and returns the request ID \([^)]+\)\s*$/u.test(line))) {
          throw new CheckFailed("missing passing headed MV3 capture result")
        }
        const path = join(cwd, report)
        if (!lstatSync(path, { throwIfNoEntry: false })?.isFile() || realpathSync(path) !== join(realpathSync(cwd), report)) {
          throw new CheckFailed("missing Playwright report")
        }
        const passed = readBrowserResults(JSON.parse(readFileSync(path, "utf8")), suites, full, started, shard, workers)
        execution.log(`${job.name} observed suites: ${JSON.stringify(passed)}\n`)
        if (!full && !shard) observed.push(...passed)
      } catch (error) {
        const output = await execution.run(`${job.name} list failure artifacts`, cwd, ["find", "browser-results",
          "(", "-type", "f", "-o", "-type", "l", ")", "(", "-name", "trace.zip", "-o", "-name", "*-diff.png", ")", "-print0"], { job, cleanup: true })
        for (const path of output.split("\0").filter(Boolean)) {
          const segments = path.split("/")
          if (segments[0] !== "browser-results" || segments[1] !== "raw") continue
          const [, , result, ...files] = segments
          const suite = [...suites].sort((a, b) => b.length - a.length)
            .find((name) => result?.startsWith(`${name}-`))
          if (!suite || result === undefined || !files.length ||
              segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
            throw new Error("could not identify the suite for a browser failure artifact")
          }
          let source = cwd
          for (const component of segments) {
            source = join(source, component)
            if (lstatSync(source).isSymbolicLink()) throw new Error("symlink in browser artifact path")
          }
          if (!realpathSync(source).startsWith(join(realpathSync(cwd), "browser-results/raw") + sep) ||
              !lstatSync(source).isFile()) throw new Error("invalid browser artifact path")
          const destination = join(execution.folder, job.name, suite, result, ...files)
          mkdirSync(dirname(destination), { recursive: true, mode: 0o700 })
          writeFileSync(destination, readFileSync(source), { mode: 0o600 })
        }
        throw error
      } finally {
        available += workers
      }
    } catch (error) {
      failures.push(error)
    }
  }

  const smoke = groups.some(({ suites }) => suites.includes("ci-browser-smoke"))
  try {
    if (!groups.length) execution.skip("browser groups", "the browser matrix is empty")
    failures.push(...await bounded([...groups, ...shards], slots, execution.signal, (item) =>
      "suites" in item
        ? browser(worker.job(`browser-${item.id}`), item.suites, item.prerequisites, false)
        : browser(worker.job(item.name), [themeScreens], undefined, false, item)))
    await remaining
    execution.signal.throwIfAborted()
    if (smoke && !execution.signal.aborted) await browser(worker.job("headed-smoke"), ["ci-browser-smoke"], undefined, true)
    else execution.skip("headed smoke", smoke ? "the run was cancelled" : "ci-browser-smoke is absent from the browser matrix")
  } catch (error) {
    failures.push(error)
  } finally {
    const cleanupFailures: unknown[] = []
    for (const release of releaseImages) {
      try {
        await release()
      } catch (error) {
        cleanupFailures.push(error)
      }
    }
    if (cleanupFailures.length) {
      const errors = [...failures, ...cleanupFailures]
      throw new AggregateError(errors, errors.map(String).join("\n"))
    }
  }
  if (failures.length) {
    const error = failures.find((failure) => !(failure instanceof CheckFailed))
    throw error ?? failures[0]
  }
  if (shards.length) {
    verifyThemeScreenFiles(expectedThemeFiles, filesSeen, "Playwright reports")
    observed.push(themeScreens)
  }
  if (JSON.stringify(observed.sort()) !== JSON.stringify(groups.flatMap(({ suites }) => suites).sort())) {
    throw new CheckFailed("observed browser suites differ from matrix")
  }
  execution.confirm([
    "commit check",
    "affected plan",
    ...(plan.install ? ["browser matrix", "gates install", "affected tasks"] : []),
    ...(tasks.some(id => taskKind(id) === "build") ? ["gates build"] : []),
    ...(tasks.some(id => taskKind(id) !== "build")
      ? [gateName(tasks.filter(id => taskKind(id) !== "build"))] : []),
    ...(checks.length ? ["root checks"] : []),
    ...groups.filter(({ suites }) => suites.some((suite) => suite !== themeScreens)).map(({ id }) => `browser-${id} tests`),
    ...shards.map(({ name }) => `${name} tests`),
    ...(smoke ? ["headed-smoke tests"] : []),
  ])
  execution.log(`Artifacts: ${JSON.stringify(registry.counts)}\n`)
  return { ...plan, tasks, groups, observed, bunVersion, node, artifacts: registry.counts,
    checks, files, executed, coveredChecks: [], executedChecks: checks }
}
