import { controller as policy } from "../config.ts"
import { Database } from "bun:sqlite"
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join, resolve, sep } from "node:path"
import { CheckFailed, Execution, Worker, saveReport } from "./local-ci-execution.ts"
import { discoverWorkflow, executeWorkflow, verifyWorkflow } from "./local-ci-workflow.ts"
import { prNumber, publishStatus, readPullRequest, repository, sha, type Status } from "./local-ci-status.ts"
import { verifyHostedCi } from "./hosted-ci.ts"
import { checkVersion, inspectVersion, versionBranch, type VersionRequest } from "./version-pr.ts"

export interface Followup {
  readonly controller: string
  state: string
  signal: AbortSignal
  expected: VersionRequest
}

interface LocalResult {
  readonly branch: string
  readonly bootstrap: boolean
  readonly controller: string
  readonly recheck: (label: string) => Promise<void>
  readonly version: VersionRequest | undefined
  readonly head: string
  readonly target: string
  readonly main: string
  readonly runId: string
  readonly evidence: string
  readonly origin: string
  readonly workflowRoot: string
}

type Finish<T> = (result: LocalResult, signal: AbortSignal) => Promise<T> | T
export const mainRef = `refs/heads/${policy.branch}`

export function safeOrigin(url: string): boolean {
  const [, name] = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+\/[^/]+)$/u.exec(url) ?? []
  return name?.replace(/\.git$/u, "").toLowerCase() === repository.toLowerCase()
}

function publishOwner(lock: string, owner: string): void {
  const previous = lstatSync(lock, { throwIfNoEntry: false })
  if (previous) {
    let marker = lock
    if (previous.isDirectory()) {
      const entries = readdirSync(lock, { withFileTypes: true })
      const entry = entries[0]
      if (entries.length !== 1 || !entry?.isFile()) throw new Error("unidentified legacy lock")
      marker = join(lock, entry.name)
    } else if (!previous.isFile()) throw new Error("invalid lock type")
    const pid = readFileSync(marker, "utf8")
    if (!/^[1-9][0-9]*$/u.test(pid) || Number(pid) > 0x7fffffff ||
        (previous.isDirectory() && marker !== join(lock, pid))) throw new Error("invalid lock owner")
    try {
      process.kill(Number(pid), 0)
      throw new Error("lock owner is running")
    } catch (probe) {
      if (!(probe instanceof Error && "code" in probe && probe.code === "ESRCH")) throw probe
    }
  }
  // Only private staging paths can be incomplete after interruption.
  const next = lock + ".next"
  const retired = lock + ".retired"
  rmSync(retired, { recursive: true, force: true })
  rmSync(next, { force: true })
  writeFileSync(next, owner, { flag: "wx", mode: 0o600 })
  if (previous?.isDirectory()) {
    renameSync(lock, retired)
    rmSync(retired, { recursive: true })
  }
  renameSync(next, lock)
}

export async function withLocalCiLock<T>(
  root: string, use: (state: string, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const state = resolve(homedir(), policy.state)
  if (state === root || state.startsWith(root + sep)) throw new Error("local CI evidence must be outside the repository")
  mkdirSync(state, { recursive: true, mode: 0o700 })
  if ((statSync(state).mode & 0o077) !== 0) throw new Error("local CI evidence directory must be private")
  const lock = join(state, policy.lock)
  const guardPath = join(state, policy.guard)
  for (const parent of new Set([dirname(lock), dirname(guardPath)])) {
    if (parent !== state) mkdirSync(parent, { recursive: true, mode: 0o700 })
  }
  const owner = String(process.pid)
  // SQLite's OS lock serializes stale-owner checks and is released even on SIGKILL.
  const guard = new Database(guardPath)
  try {
    guard.run("PRAGMA busy_timeout = 0")
    guard.run("BEGIN EXCLUSIVE")
    publishOwner(lock, owner)
  } catch (error) {
    guard.close()
    throw new Error("local CI could not acquire the exclusive merge lock", { cause: error })
  }

  const interruption = new AbortController()
  const interrupt = () => interruption.abort(new Error("local CI interrupted"))
  const signals = ["SIGHUP", "SIGINT", "SIGTERM"] as const
  for (const signal of signals) process.on(signal, interrupt)
  try {
    return await use(state, interruption.signal)
  } finally {
    for (const signal of signals) process.off(signal, interrupt)
    try {
      if (existsSync(lock) && readFileSync(lock, "utf8") === owner) unlinkSync(lock)
    } finally {
      guard.close()
    }
  }
}

export async function checkPullRequest<T>(pr: string, mode: "diagnostic" | "merge", finish: Finish<T>, followup?: Followup): Promise<T> {
  const root = resolve(import.meta.dirname, "../../..")
  const request = await readPullRequest(pr, { ...followup, versionBranch })
  async function gate(state: string, signal: AbortSignal) {
    const version = request.branch === versionBranch
      ? await checkVersion(pr, request.head, request.target, followup?.expected.version, signal, followup ? "local" : "hosted") : undefined
    const evidence = mkdtempSync(join(state, "run-"))
    const runId = evidence.slice(state.length + 1)
    const execution = new Execution(evidence, signal)
    const startedAt = new Date().toISOString()
    const git = (step: string, cwd: string, ...args: string[]) =>
      execution.run(step, cwd, ["git", "-c", "core.hooksPath=/dev/null", ...args])
    let pending = false
    let temporary: string | undefined
    let origin: string | undefined
    let main: string | undefined
    let comparison: string | undefined
    let controller: string | undefined
    let bootstrap = false
    let selectedWorkflow: Awaited<ReturnType<typeof discoverWorkflow>> | undefined
    let verifiedWorkflow: typeof selectedWorkflow
    let platform: string | undefined
    let plan: Awaited<ReturnType<typeof executeWorkflow>> | undefined
    let hosted: Awaited<ReturnType<typeof verifyHostedCi>> | undefined
    const diagnostic = !version && mode === "diagnostic"
    let passed = false
    let problem: unknown

    function persist(verdict: Status): void {
      saveReport(execution, { repository, pr, runId, startedAt, finishedAt: new Date().toISOString(),
        ...request, version, main, comparison, controller, platform, ci: !version,
        workflowPath: selectedWorkflow?.path, workflowSha256: verifiedWorkflow?.sha256,
        hosted, plan, commands: execution.results, omissions: execution.omissions,
        commitCheck: execution.results.find(({ step }) => step === "commit check")?.exitCode,
        headedSmoke: execution.results.find(({ step }) => step === "headed-smoke tests")?.exitCode,
        logLocation: join(evidence, "run.log"), verdict,
      })
    }

    async function recheck(label: string): Promise<void> {
      const current = await readPullRequest(pr, { expected: request, signal, versionBranch })
      const remote = (await git(label, root, "ls-remote", "--exit-code", policy.remote, mainRef)).trim()
      const [remoteSha, ref] = remote.split("\t")
      if (ref !== mainRef) throw new Error("unexpected origin/main reference")
      const latest = sha(remoteSha, "origin/main")
      if (latest !== main || current.target !== request.target) {
        if (bootstrap) throw new Error("approved bootstrap target or origin/main changed")
        if (version) throw new Error("version PR target or origin/main changed; rerun the check")
        execution.log(`Main advanced during ${label}: target=${current.target}, origin/main=${latest}\n`)
      }
    }

    try {
      if (diagnostic) {
        await publishStatus(request.head, runId, "pending")
        pending = true
      }
      execution.log(`Run ${runId} for PR ${pr}, CI=${!version}, H=${request.head}, B=${request.target}\n`)
      origin = (await git(policy.remote, root, "remote", "get-url", policy.remote)).trim()
      if (!safeOrigin(origin)) throw new Error("origin must refer to the Review Desk repository on GitHub")
      controller = sha((await git("controller revision", root, "rev-parse", "HEAD")).trim(), "controller")
      if (await git("controller cleanliness", root, "status", "--porcelain", policy.clean) !== "") {
        throw new Error("local CI requires a clean controller checkout")
      }
      if (diagnostic) platform = (await execution.run("platform", root, ["uname", "-srm"])).trim()
      temporary = mkdtempSync(join(tmpdir(), "review-desk-ci-"))
      const staging = join(temporary, "history.git")
      await git("initialize history", root, "init", policy.bare, staging)
      await git("fetch main and pull request", staging, "fetch", policy.noTags, origin,
        `+${mainRef}:${mainRef}`, `+refs/pull/${pr}/head:refs/heads/candidate`)
      main = sha((await git("fetched main", staging, "rev-parse", mainRef)).trim(), "origin/main")
      if (followup) {
        if (controller !== followup.controller) throw new Error("trusted controller revision changed")
      } else if (controller !== main && (version || controller !== request.initialTarget)) {
        const authorization = join(state, policy.approval)
        if (version || main !== policy.bootstrap || request.target !== main || controller !== request.head ||
            readFileSync(authorization, "utf8").trim() !== `${pr} ${request.head}`) {
          throw new Error("use fetched main or the approved bootstrap controller for this exact PR and head")
        }
        bootstrap = true
      }
      if (sha((await git("fetched head", staging, "rev-parse", "refs/heads/candidate")).trim(), "fetched head") !== request.head) {
        throw new Error("PR head changed during fetch")
      }
      await git("verify target commit", staging, "cat-file", "-e", `${request.target}^{commit}`)
      comparison = sha((await git("comparison base", staging, "merge-base", main, request.head)).trim(), "merge base")
      execution.log(`M=${main}, C=${comparison}, controller=${controller}, platform=${platform}\n`)
      if (version) {
        if (request.target !== main) throw new Error("version PR target differs from main")
        await inspectVersion(version, comparison, (step, ...args) => git(step, staging, ...args))
        execution.log("Verified version PR " + version.version + "\n")
      }
      selectedWorkflow = await discoverWorkflow((step, ...args) => git(step, staging, ...args), request.head)
      const { path: workflowPath } = selectedWorkflow
      execution.log(`Selected candidate workflow ${workflowPath}\n`)
      verifiedWorkflow = verifyWorkflow(selectedWorkflow,
        await git("read candidate workflow", staging, "show", `${request.head}:${workflowPath}`))
      execution.log(`Verified candidate workflow ${workflowPath} SHA-256 ${verifiedWorkflow.sha256}\n`)

      if (diagnostic) {
        const bundle = join(temporary, "history.bundle")
        await git("export credential-free history", staging, "bundle", "create", bundle, "--all")
        const worker = new Worker(join(temporary, "worker"))
        plan = await executeWorkflow(execution, worker, bundle, {
          ...request, main, comparison, workflow: verifiedWorkflow,
        })
      }
      await recheck("verify run revisions")
      passed = true
    } catch (error) {
      problem = error
    } finally {
      try {
        persist(passed ? "pending" : problem instanceof CheckFailed ? "failure" : "error")
      } catch (error) {
        passed = false
        problem = new Error(`could not retain local CI evidence at ${evidence}: ${String(problem ?? error)}`, { cause: error })
      }
      try {
        if (temporary) rmSync(temporary, { recursive: true, force: true })
      } catch (error) {
        problem = new Error(`could not remove local CI workspace: ${String(error)}${problem === undefined ? "" : `; run failed: ${String(problem)}`}`,
          { cause: problem ?? error })
        passed = false
      }
    }

    try {
      if (signal.aborted) {
        problem ??= signal.reason
        passed = false
      }
      if (!passed) throw problem
      if (controller === undefined || main === undefined || origin === undefined || verifiedWorkflow === undefined) {
        throw new Error("origin/main or the candidate workflow was not resolved")
      }
      if (pending) await publishStatus(request.head, runId, "success")
      await recheck("verify before merge")
      if (!version && mode === "merge") {
        hosted = await verifyHostedCi(pr, request, signal)
        execution.log(`Verified GitHub Actions for ${request.head} at ${hosted.url}\n`)
        console.log(`GitHub Actions passed for PR #${pr}: ${hosted.url}`)
      }
      signal.throwIfAborted()
      persist("success")
    } catch (error) {
      const verdict: Status = error instanceof CheckFailed ? "failure" : "error"
      try {
        persist(verdict)
        execution.log(`Run failed: ${String(error)}\n`)
      } catch {
        if (pending) await publishStatus(request.head, runId, "error")
        throw new Error(`could not retain local CI evidence at ${evidence}: ${execution.sanitize(String(error))}`, { cause: error })
      }
      if (pending) await publishStatus(request.head, runId, verdict)
      throw new Error(execution.sanitize(String(error)), { cause: error })
    }

    return await finish({ ...request, bootstrap, controller, version, recheck, main, runId, evidence, origin, workflowRoot: dirname(verifiedWorkflow.scripts) }, signal)
  }
  return followup ? gate(followup.state, followup.signal) : withLocalCiLock(root, gate)
}

if (import.meta.main) {
  try {
    const pr = prNumber(process.argv.slice(2), "local-ci")
    await checkPullRequest(pr, "diagnostic", ({ head, runId, evidence, version }) =>
      console.log(`${version ? "Version inspection" : "Local CI"} ${runId} passed for ${head}. Evidence: ${evidence}`))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
