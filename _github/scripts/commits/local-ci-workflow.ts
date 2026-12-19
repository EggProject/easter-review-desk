import { createHash, randomUUID } from "node:crypto"
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, join, normalize, sep } from "node:path"
import type { RootCheckId } from "../affected/root-checks.ts"
import {
  CheckFailed, bounded, digest, materialize, Registry, treeManifest, VerificationFailed,
  type Execution, type Job, type Manifest, type Worker,
} from "./local-ci-execution.ts"
import {
  readBrowserResults, readBrowserMatrix, readGraph, readPlan, readSummary, readTasks, taskKind,
  type BrowserGroup, type TurboGraph, type TurboSummary, type TurboTask,
} from "./local-ci-plan.ts"

export const reviewedWorkflow = {
  path: "_github/workflows/ci.yml",
  scripts: "_github/scripts",
  sha256: "cbba4494382eba884e110e163a1e641687695219276a41c2e9b6bccbacab5278",
} as const

const parallelWorkflow = {
  ...reviewedWorkflow,
  sha256: "062dc43fbd3bbc0c229cf00cd8187bcc6195f7675df52d7aa79b8752efadef36",
} as const

const forbiddenWorkflowPath = ".github/workflows/ci.yml"
type ReviewedWorkflow = typeof reviewedWorkflow | typeof parallelWorkflow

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
    throw new Error(`candidate contains forbidden hosted CI workflow ${forbiddenWorkflowPath}`)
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
  const sha256 = createHash("sha256").update(contents).digest("hex")
  if (sha256 === reviewedWorkflow.sha256) return reviewedWorkflow
  if (sha256 === parallelWorkflow.sha256) return parallelWorkflow
  throw new Error(`${workflow.path} differs from the reviewed workflow; review local CI parity before merging`)
}

const nodeVersion = "26.13.1"
const commitlintImage = "commitlint/commitlint:21.3.0@sha256:62fd292ea9765218ae76b2db37d61d58b97ed11f1e15bc75d5419376e051ac5a"
const browserOutput = ["--trace", "retain-on-failure", "--output", "/repo/browser-results/raw"] as const
const excludedCapture = "(^| )ci-browser-smoke/extension\\.SPEC\\.ts the headed MV3 worker captures the reference colours and returns the request ID$"
const testKitTest = "@easter-review-desk-mcp/test-kit#test"
const browserTask = (suite: string) => `@easter-review-desk-mcp/test-kit#browser:${suite}`
// Two is the smallest bound that runs browser groups in parallel on the shared Mac, see .r406/advisor-c.md.
export const browserSlots = 2
// The browser launcher installs the Linux packages next to the host ones off Linux, so one install serves both sides.
const installFlags = process.platform === "linux" ? []
  : ["--os=linux", `--os=${process.platform}`, "--cpu=arm64", "--cpu=x64"]
// A test-kit test run executes these root checks and steps too, so a verified run of it covers them.
const coveredBy: Partial<Record<RootCheckId | "browser integration", string>> = {
  "ci-affected": testKitTest, "browser integration": testKitTest,
}

export interface BrowserImageStep {
  readonly prepare: readonly [string, ...string[]]
  readonly identity: readonly string[]
  readonly variable: string
}

export const browserImageStep: BrowserImageStep = {
  prepare: ["bun", "-e", 'import { prepareBrowserImage } from "./scripts/browser/index.ts"; console.log(prepareBrowserImage())'],
  identity: ["scripts/browser/index.ts"],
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

export async function executeWorkflow(execution: Execution, worker: Worker, staging: string, inputs: WorkflowInputs,
  image: BrowserImageStep = browserImageStep) {
  const { head, target, main, comparison, workflow: { scripts } } = inputs
  const select = `${scripts}/affected/select.ts`
  const check = `${scripts}/commits/check.mts`
  const registry = new Registry()
  const store = join(worker.folder, "registry")
  const run = (step: string, job: Job, cwd: string, argv: readonly [string, ...string[]], env?: Record<string, string>) =>
    execution.run(step, cwd, argv, { job, env })
  const validate = (step: string, job: Job, cwd: string, argv: readonly [string, ...string[]], env?: Record<string, string>) =>
    execution.run(step, cwd, argv, { job, env, validation: true })

  async function verifyCheckout(step: string, job: Job, cwd: string): Promise<void> {
    const [sha, ref, tree] = (await run(`${step} revisions`, job, cwd,
      ["git", "rev-parse", "HEAD", "refs/remotes/origin/main", "HEAD^{tree}"])).trimEnd().split("\n")
    const status = await run(`${step} cleanliness`, job, cwd, ["git", "status", "--porcelain", "--untracked-files=all", "--branch"])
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
    const manifest: unknown = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
    const workspaces = typeof manifest === "object" && manifest !== null && "workspaces" in manifest &&
      Array.isArray(manifest.workspaces) ? manifest.workspaces.filter((entry) => typeof entry === "string") : []
    return treeManifest(root, ["node_modules", ...workspaces.map((folder) => join(folder, "node_modules"))], true)
  }

  function installIdentity(root: string, bun: string, node: string): unknown {
    const manifest: unknown = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
    const workspaces = typeof manifest === "object" && manifest !== null && "workspaces" in manifest &&
      Array.isArray(manifest.workspaces) ? manifest.workspaces : []
    if (!workspaces.every((entry) => typeof entry === "string" && !/[*?[\]{}!]/u.test(entry))) return undefined
    const files = ["package.json", "bun.lock", "bun.lockb", "bunfig.toml", ".npmrc",
      ...workspaces.map((folder: string) => join(folder, "package.json"))]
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
      await run(`${job.name} install`, installJob, path, ["bun", "install", "--frozen-lockfile", ...installFlags])
      await verifyCheckout(`${installJob.name} result`, installJob, path)
      return { path, manifest: installManifest(path) }
    }, async (snapshot) => {
      if (installManifest(snapshot.path).digest !== snapshot.manifest?.digest) {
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

  async function turbo(step: string, job: Job, cwd: string, ids: readonly string[], serial: boolean): Promise<TurboSummary> {
    const runs = join(cwd, ".turbo/runs")
    const before = new Set(existsSync(runs) ? readdirSync(runs) : [])
    // Explicit IDs with --only run exactly the planned closure, and write-only caching keeps unverified cache hits out.
    await validate(step, job, cwd, ["bunx", "turbo", "run", ...ids, "--only", "--cache=local:w", "--summarize",
      ...(serial ? ["--concurrency=1"] : [])])
    const created = existsSync(runs) ? readdirSync(runs).filter((name) => name.endsWith(".json") && !before.has(name)) : []
    const [summary] = created
    if (summary === undefined || created.length !== 1) throw new Error(`${step} did not write exactly one Turbo run summary`)
    return readSummary(readFileSync(join(runs, summary), "utf8"), ids)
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
      const claim = registry.claim<BuildOutput>("build", identity, install === undefined ? [] : [install])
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
      return identity === undefined ? [] : [[taskId, registry.claim<BuildOutput>("build", identity, install === undefined ? [] : [install])] as const]
    }))
    try {
      for (const task of tasks.filter((item) => !produced.includes(item))) {
        const identity = identities.get(task.taskId)
        const key = registry.key("build", identity)
        const output = await registry.get<BuildOutput>("build", identity)
        const intact = treeManifest(output.path, output.outputs, true).digest === output.manifest.digest
        if (intact) for (const folder of output.outputs) materialize(join(output.path, folder), join(cwd, folder))
        if (intact && treeManifest(cwd, output.outputs, true).digest === output.manifest.digest) {
          registry.materialized("build")
          continue
        }
        registry.reject("build", key)
        produced.push(task)
        if (!registry.has("build", identity)) claims.set(task.taskId, registry.claim<BuildOutput>("build", identity, install === undefined ? [] : [install]))
      }
      if (!produced.length) {
        execution.skip(`${job.name} prerequisites`, "every prerequisite output was reused from a verified build")
        return
      }
      const summary = await turbo(`${job.name} prerequisites`, job, cwd, produced.map(({ taskId }) => taskId).sort(), false)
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
  const turboGates = ["build", "test", "typecheck", "lint"]
  let node: string | undefined
  let tasks: readonly string[] = []
  let groups: readonly BrowserGroup[] = []
  let install: string | undefined
  let installed = false
  const summaries = new Map<string, TurboSummary>()
  const verified = (id: string | undefined) => id !== undefined && [...summaries.values()]
    .some((summary) => summary.tasks.some(({ taskId, exitCode, cache }) => taskId === id && exitCode === 0 && cache === "MISS"))
  const covered = (step: RootCheckId | "browser integration") => verified(coveredBy[step])
  const browserIntegration = () => (plan.checks.includes("ci-affected") || groups.length > 0) && !covered("browser integration")
  const checks = () => plan.checks.filter((id) => !covered(id))
  const gatesJob = worker.job("gates")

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
      groups = readBrowserMatrix(
        await run("browser matrix", gatesJob, gates, ["bun", "run", `${scripts}/affected/browser-plan.ts`, comparison, head]),
      )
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

    tasks = plan.install ? readTasks(
      await run("affected tasks", gatesJob, gates, ["bun", "run", select, comparison, head],
        { TURBO_SCM_BASE: comparison, TURBO_SCM_HEAD: head }),
      plan.checks,
    ) : []
    if (tasks.length === 0) execution.skip("affected Turbo gates", "the affected task list is empty")
    for (const kind of turboGates) {
      const ids = tasks.filter((id) => taskKind(id) === kind)
      if (!ids.length) continue
      const serial = kind === "test" && inputs.workflow.sha256 === reviewedWorkflow.sha256
      const summary = await turbo(`gates ${kind}`, gatesJob, gates, ids, serial)
      summaries.set(kind, summary)
      if (kind === "build") publish(summary, gates, install)
    }
    if (checks().length) {
      await validate("root checks", gatesJob, gates, ["bun", "run", `${scripts}/check/run.ts`, ...checks()])
    } else execution.skip("root checks", plan.checks.length ? `a verified ${testKitTest} run covers them` : "the affected root-check list is empty")
    if (browserIntegration()) {
      await validate("browser integration", gatesJob, join(gates, "packages/test-kit"), ["bun", "run", "test:ci-browser"])
    } else execution.skip("browser integration", covered("browser integration") ? `a verified ${testKitTest} run covers it` : "no browser groups or ci-affected check")
  } catch (error) {
    failures.push(error)
  }

  async function browserImage(job: Job, cwd: string, endpoint: Record<string, string>): Promise<Record<string, string>> {
    const targetPlatform = process.arch === "arm64" ? "linux/arm64" : "linux/amd64"
    const files = image.identity.map((file) => {
      const hash = fileDigest(join(cwd, file))
      if (!hash) throw new VerificationFailed("missing browser image input")
      return [file, hash] as const
    })
    const identity = { files: Object.fromEntries(files), endpoint, targetPlatform }
    const id = await registry.use("image", identity, async () => {
      const built = (await run(`${job.name} browser image`, job, cwd, image.prepare, endpoint)).trim()
      if (!/^sha256:[0-9a-f]{64}$/u.test(built)) throw new VerificationFailed("invalid browser image ID")
      const inspected = (await run(`${job.name} browser image identity`, job, cwd,
        ["docker", "image", "inspect", "--format", "{{.Id}} {{.Os}}/{{.Architecture}}", built], endpoint)).trim()
      if (inspected !== `${built} ${targetPlatform}`) {
        throw new VerificationFailed("the browser image ID or platform differs from the built image")
      }
      return built
    }, (value) => Promise.resolve(value))
    return { [image.variable]: id, REVIEW_DESK_VERIFIED_INSTALL: targetPlatform }
  }

  const observed: string[] = []
  async function browser(job: Job, suites: readonly string[], planned: readonly string[] | undefined, full: boolean) {
    try {
      if (!installed) throw new Error("browser jobs need the dependency install")
      const cwd = await workspace(job, { bun: bunVersion, node: node ?? "" })
      const ids = suites.map(browserTask)
      const graph = readGraph(await run(`${job.name} prerequisite graph`, job, cwd,
        ["bunx", "turbo", "run", ...ids, "--dry=json"]), ids)
      // Each suite's own edges decide its builds, so a job never inherits the builds of a sibling it does not run.
      const own = [...new Set(graph.tasks.filter(({ taskId }) => ids.includes(taskId)).flatMap(({ dependencies }) => dependencies))].sort()
      if (own.some((id) => taskKind(id) !== "build") || (planned !== undefined && JSON.stringify(own) !== JSON.stringify(planned))) {
        throw new Error(`${job.name} prerequisites ${planned?.join(" ") ?? ""} differ from the suite graph ${own.join(" ")}`)
      }
      await prerequisites(job, cwd, graph, own, install)
      const [first, ...others] = suites
      if (first === undefined) throw new Error("browser group has no suite")
      const endpoint = await worker.requireDocker(execution, job)
      const report = `browser-results/${randomUUID()}.json`
      const env = { ...endpoint, ...await browserImage(job, cwd, endpoint), PLAYWRIGHT_JSON_OUTPUT_FILE: `/repo/${report}` }
      await run(`${job.name} artifact directory`, job, cwd, ["mkdir", "-p", "browser-results/raw"])
      try {
        const started = Date.now()
        const output = await validate(`${job.name} tests`, job, cwd, ["bun", "run", "browser", first,
          ...others.map((suite) => `browser/${suite}/`), "--update-snapshots=none", ...browserOutput,
          ...(full ? [] : ["--grep-invert", excludedCapture]), "--reporter=list,json"], env)
        if (full && !execution.sanitize(output).split("\n").some((line) =>
          /^\s*(?:✓|ok)\s+\d+ (?:browser\/)?ci-browser-smoke\/extension\.SPEC\.ts:\d+:\d+ › the headed MV3 worker captures the reference colours and returns the request ID \([^)]+\)\s*$/u.test(line))) {
          throw new CheckFailed("missing passing headed MV3 capture result")
        }
        const path = join(cwd, report)
        if (!lstatSync(path, { throwIfNoEntry: false })?.isFile() || realpathSync(path) !== join(realpathSync(cwd), report)) {
          throw new CheckFailed("missing Playwright report")
        }
        const passed = readBrowserResults(JSON.parse(readFileSync(path, "utf8")), suites, full, started)
        execution.log(`${job.name} observed suites: ${JSON.stringify(passed)}\n`)
        if (!full) observed.push(...passed)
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
      }
    } catch (error) {
      failures.push(error)
    }
  }

  if (!groups.length) execution.skip("browser groups", "the browser matrix is empty")
  failures.push(...await bounded(groups, browserSlots, execution.signal, (group) =>
    browser(worker.job(`browser-${group.id}`), group.suites, group.prerequisites, false)))
  const smoke = groups.some(({ suites }) => suites.includes("ci-browser-smoke"))
  if (smoke && !execution.signal.aborted) await browser(worker.job("headed-smoke"), ["ci-browser-smoke"], undefined, true)
  else execution.skip("headed smoke", smoke ? "the run was cancelled" : "ci-browser-smoke is absent from the browser matrix")
  if (failures.length) {
    const error = failures.find((failure) => !(failure instanceof CheckFailed))
    throw error ?? failures[0]
  }
  if (JSON.stringify(observed.sort()) !== JSON.stringify(groups.flatMap(({ suites }) => suites).sort())) {
    throw new CheckFailed("observed browser suites differ from matrix")
  }
  execution.confirm([
    "commit check",
    "affected plan",
    ...(plan.install ? ["browser matrix", "gates install", "affected tasks"] : []),
    ...[...new Set(tasks.map(taskKind))].map((kind) => `gates ${kind}`),
    ...(checks().length ? ["root checks"] : []),
    ...(browserIntegration() ? ["browser integration"] : []),
    ...groups.map(({ id }) => `browser-${id} tests`),
    ...(smoke ? ["headed-smoke tests"] : []),
  ])
  execution.log(`Artifacts: ${JSON.stringify(registry.counts)}\n`)
  return { ...plan, tasks, groups, observed, bunVersion, node, artifacts: registry.counts,
    coveredChecks: plan.checks.filter((id) => covered(id)), executedChecks: checks() }
}
