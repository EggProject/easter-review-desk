import { createHash } from "node:crypto"
import { lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, sep } from "node:path"
import { CheckFailed, type Execution, type Worker } from "./local-ci-execution.ts"
import { readBrowserMatrix, readPlan, readTasks } from "./local-ci-plan.ts"

export const reviewedWorkflows = [
  {
    root: ".github",
    path: ".github/workflows/ci.yml",
    scripts: ".github/scripts",
    sha256: "3b80e2af9e4fd3b50aced1afc5a470d21a229624d47846afe6707a9a78a369b4",
  },
  {
    root: "_github",
    path: "_github/workflows/ci.yml",
    scripts: "_github/scripts",
    sha256: "cbba4494382eba884e110e163a1e641687695219276a41c2e9b6bccbacab5278",
  },
] as const

type ReviewedWorkflow = typeof reviewedWorkflows[number]

export async function discoverWorkflow(
  git: (step: string, ...args: string[]) => Promise<string>, head: string,
): Promise<ReviewedWorkflow> {
  const tree = await git("inspect candidate workflows", "ls-tree", "-z", head, "--",
    ...reviewedWorkflows.map(({ path }) => path))
  return selectWorkflow(tree)
}

export function selectWorkflow(tree: string): ReviewedWorkflow {
  if (tree === "") throw new Error("candidate has neither reviewed workflow path")
  const entries = tree.split("\0")
  if (entries.pop() !== "") throw new Error("malformed candidate workflow tree output")
  const [entry, ...others] = entries
  if (others.length) throw new Error("candidate has multiple workflow entries; expected exactly one reviewed workflow path")

  const [, mode, kind, path] = /^(\d{6}) (blob|tree|commit) [0-9a-f]{40}\t([^\n]+)$/u.exec(entry ?? "") ?? []
  const workflow = reviewedWorkflows.find((version) => version.path === path)
  if (!workflow) throw new Error("malformed candidate workflow tree entry")
  if (kind !== "blob" || (mode !== "100644" && mode !== "100755")) {
    throw new Error(`${workflow.path} must be a tracked regular file`)
  }
  return workflow
}

export function verifyWorkflow(workflow: ReviewedWorkflow, contents: string): ReviewedWorkflow {
  if (createHash("sha256").update(contents).digest("hex") !== workflow.sha256) {
    throw new Error(`${workflow.path} differs from the reviewed workflow; review local CI parity before merging`)
  }
  return workflow
}

const nodeVersion = "26.13.1"
const commitlintImage = "commitlint/commitlint:21.3.0@sha256:62fd292ea9765218ae76b2db37d61d58b97ed11f1e15bc75d5419376e051ac5a"
const install = ["bun", "install", "--frozen-lockfile"] as const
const browserOutput = ["--trace", "retain-on-failure", "--output", "/repo/browser-results/raw"] as const
const excludedCapture = "(^| )ci-browser-smoke/extension\\.SPEC\\.ts the headed MV3 worker captures the reference colours and returns the request ID$"

export interface WorkflowInputs {
  readonly head: string
  readonly target: string
  readonly main: string
  readonly comparison: string
  readonly versionPr: boolean
  readonly workflow: ReviewedWorkflow
}

export async function executeWorkflow(execution: Execution, worker: Worker, staging: string, inputs: WorkflowInputs) {
  const { head, target, main, comparison, versionPr, workflow: { scripts } } = inputs
  const select = `${scripts}/affected/select.ts`
  const check = `${scripts}/commits/check.mts`
  const run = (step: string, cwd: string, argv: readonly [string, ...string[]], env?: Record<string, string>) =>
    execution.run(step, cwd, argv, { worker, env })
  const validate = (step: string, cwd: string, argv: readonly [string, ...string[]], env?: Record<string, string>) =>
    execution.run(step, cwd, argv, { worker, env, validation: true })
  let docker: Promise<Record<string, string>> | undefined
  const requireDocker = () => docker ??= worker.requireDocker(execution)

  async function checkout(job: string): Promise<string> {
    const cwd = join(worker.folder, job)
    await run(`${job} clone`, worker.folder, ["git", "clone", "--no-local", "--no-checkout", "--template=", staging, cwd])
    await run(`${job} main ref`, cwd, ["git", "update-ref", "refs/remotes/origin/main", main])
    await run(`${job} checkout`, cwd, ["git", "checkout", "--detach", head])
    const sha = await run(`${job} head`, cwd, ["git", "rev-parse", "HEAD"])
    const dirty = await run(`${job} cleanliness`, cwd, ["git", "status", "--porcelain", "--untracked-files=all"])
    if (sha.trim() !== head || dirty !== "") throw new Error(`${job} checkout is dirty or has the wrong HEAD`)
    return cwd
  }

  const planDir = await checkout("plan")
  const bunVersion = versionPr ? undefined : (await run("Bun version", planDir, ["bun", "--version"])).trim()
  const plan = versionPr ? { install: false, checks: [] } : readPlan(
    await run("affected plan", planDir, ["bun", "run", select, "--plan", comparison, head]),
  )
  if (versionPr) execution.skip("affected plan", "same-repository release-please version pull request")
  if (plan.install) await run("plan install", planDir, install)
  else execution.skip("plan install and browser planner", "the plan does not require dependencies")
  const groups = plan.install ? readBrowserMatrix(
    await run("browser matrix", planDir, ["bun", "run", `${scripts}/affected/browser-plan.ts`, comparison, head]),
  ) : []
  execution.log(`Validated plan: ${JSON.stringify({ ...plan, groups })}\n`)

  const failures: unknown[] = []
  const turboGates = ["build", "test", "typecheck", "lint"]
  let node: string | undefined
  let tasks: readonly string[] = []
  const browserIntegration = () => (plan.checks.includes("ci-affected") || groups.length > 0) &&
    !tasks.includes("@easter-review-desk-mcp/test-kit#test")

  try {
    const gates = await checkout("gates")
    if (plan.install) {
      node = (await run("Node version", gates, ["node", "--version"])).trim()
      if (node !== `v${nodeVersion}`) throw new Error(`local CI requires Node ${nodeVersion}`)
      await run("gates install", gates, install)
      await validate("commit check", gates, ["node", check, target, head])
    } else {
      execution.skip("gates install and affected task selection", "the plan does not require dependencies")
      const endpoint = await requireDocker()
      const { uid, gid } = statSync(gates)
      await validate("commit check", gates, ["docker", "run", "--rm", "--network", "none", "--user", [uid, gid].join(":"),
        "-v", `${gates}:/repo:ro`, "-w", "/repo", "-e", "CI=true", "-e", "COMMITLINT_BIN=commitlint",
        "--entrypoint", "node", commitlintImage, "--experimental-strip-types", check, target, head], endpoint)
    }

    const scm = { TURBO_SCM_BASE: comparison, TURBO_SCM_HEAD: head }
    tasks = plan.install ? readTasks(
      await run("affected tasks", gates, ["bun", "run", select, comparison, head], scm),
      plan.checks,
    ) : []
    if (tasks.length === 0) execution.skip("affected Turbo gates", "the affected task list is empty")
    else for (const task of turboGates) {
      await validate(`affected ${task}`, gates, ["bunx", "turbo", "run", task, "--affected",
        ...(task === "test" ? ["--concurrency=1"] : [])], scm)
    }
    if (plan.checks.length) {
      await validate("root checks", gates, ["bun", "run", `${scripts}/check/run.ts`, ...plan.checks])
    } else execution.skip("root checks", "the affected root-check list is empty")
    if (browserIntegration()) {
      await validate("browser integration", join(gates, "packages/test-kit"), ["bun", "run", "test:ci-browser"])
    } else execution.skip("browser integration", tasks.includes("@easter-review-desk-mcp/test-kit#test") ? "the affected test-kit task covers it" : "no browser groups or ci-affected check")

  } catch (error) {
    failures.push(error)
  }

  async function browser(job: string, suites: readonly string[], prerequisites: readonly string[], full: boolean) {
    try {
      const cwd = await checkout(job)
      await run(`${job} install`, cwd, install)
      if (prerequisites.length) await run(`${job} prerequisites`, cwd, ["bunx", "turbo", "run", ...prerequisites])
      else execution.skip(`${job} prerequisites`, "the browser group has no build prerequisites")
      const [first, ...others] = suites
      if (first === undefined) throw new Error("browser group has no suite")
      const endpoint = await requireDocker()
      await run(`${job} artifact directory`, cwd, ["mkdir", "-p", "browser-results/raw"])
      try {
        const output = await validate(`${job} tests`, cwd, ["bun", "run", "browser", first,
          ...others.map((suite) => `browser/${suite}/`), "--update-snapshots=none", ...browserOutput,
          ...(full ? [] : ["--grep-invert", excludedCapture])], endpoint)
        if (full && !execution.sanitize(output).split("\n").some((line) =>
          /^\s*(?:✓|ok)\s+\d+ (?:browser\/)?ci-browser-smoke\/extension\.SPEC\.ts:\d+:\d+ › the headed MV3 worker captures the reference colours and returns the request ID \([^)]+\)\s*$/u.test(line))) {
          throw new CheckFailed("missing passing headed MV3 capture result")
        }
      } catch (error) {
        const output = await execution.run(`${job} list failure artifacts`, cwd, ["find", "browser-results",
          "(", "-type", "f", "-o", "-type", "l", ")", "(", "-name", "trace.zip", "-o", "-name", "*-diff.png", ")", "-print0"], { worker, cleanup: true })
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
          const destination = join(execution.folder, job, suite, result, ...files)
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
  for (const group of groups) await browser(`browser-${group.id}`, group.suites, group.prerequisites, false)
  const smoke = groups.find(({ suites }) => suites.includes("ci-browser-smoke"))
  if (smoke) await browser("headed-smoke", ["ci-browser-smoke"], smoke.prerequisites, true)
  else execution.skip("headed smoke", "ci-browser-smoke is absent from the browser matrix")
  if (failures.length) {
    const error = failures.find((failure) => !(failure instanceof CheckFailed))
    throw error ?? failures[0]
  }
  execution.confirm([
    "commit check",
    ...(versionPr ? [] : ["affected plan"]),
    ...(plan.install ? ["plan install", "browser matrix", "gates install", "affected tasks"] : []),
    ...(tasks.length ? ["affected build", "affected test", "affected typecheck", "affected lint"] : []),
    ...(plan.checks.length ? ["root checks"] : []),
    ...(browserIntegration() ? ["browser integration"] : []),
    ...groups.flatMap(({ id, prerequisites }) => [
      `browser-${id} install`, `browser-${id} tests`,
      ...(prerequisites.length ? [`browser-${id} prerequisites`] : []),
    ]),
    ...(smoke ? ["headed-smoke install", "headed-smoke tests",
      ...(smoke.prerequisites.length ? ["headed-smoke prerequisites"] : [])] : []),
  ])
  return { ...plan, tasks, groups, bunVersion, node }
}
