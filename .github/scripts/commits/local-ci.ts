import { mkdirSync, mkdtempSync, rmSync, chmodSync, readFileSync, statSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join, resolve, sep } from "node:path"
import { CheckFailed, Execution, Worker, saveReport } from "./local-ci-execution.ts"
import { executeWorkflow, verifyWorkflow, workflowDigest, workflowPath } from "./local-ci-workflow.ts"
import { prNumber, publishStatus, readPullRequest, repository, sha, type PullRequest, type Status } from "./local-ci-status.ts"

interface LocalResult {
  readonly head: string
  readonly target: string
  readonly main: string
  readonly runId: string
  readonly evidence: string
}

type Finish<T> = (result: LocalResult) => Promise<T> | T
const mainRef = "refs/heads/main"

function safeOrigin(url: string): boolean {
  const [, name] = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+\/[^/]+)$/u.exec(url) ?? []
  return name?.replace(/\.git$/u, "").toLowerCase() === repository.toLowerCase()
}

export async function localCi<T>(pr: string, finish: Finish<T>): Promise<T> {
  const root = resolve(import.meta.dirname, "../../..")
  const state = resolve(homedir(), ".local/state/review-desk/local-ci")
  if (state === root || state.startsWith(root + sep)) throw new Error("local CI evidence must be outside the repository")
  const request = readPullRequest(pr)
  mkdirSync(state, { recursive: true, mode: 0o700 })
  if ((statSync(state).mode & 0o077) !== 0) throw new Error("local CI evidence directory must be private")
  const lock = join(state, "merge.lock")
  try {
    mkdirSync(lock, { mode: 0o700 })
  } catch (error) {
    throw new Error("local CI could not acquire the exclusive merge lock", { cause: error })
  }

  const interruption = new AbortController()
  const interrupt = () => interruption.abort(new Error("local CI interrupted"))
  process.on("SIGINT", interrupt)
  process.on("SIGTERM", interrupt)
  let temporary: string | undefined
  try {
    temporary = mkdtempSync(join(tmpdir(), "review-desk-ci-"))
    const evidence = mkdtempSync(join(state, "run-"))
    const runId = evidence.slice(state.length + 1)
    const execution = new Execution(evidence, interruption.signal)
    const startedAt = new Date().toISOString()
    const git = (step: string, cwd: string, ...args: string[]) =>
      execution.run(step, cwd, ["git", "-c", "core.hooksPath=/dev/null", ...args])
    const staging = join(temporary, "history.git")
    let pending = false
    let worker: Worker | undefined
    let main: string | undefined
    let comparison: string | undefined
    let controller: string | undefined
    let platform: string | undefined
    let plan: Awaited<ReturnType<typeof executeWorkflow>> | undefined
    let passed = false
    let problem: unknown

    function persist(verdict: Status): void {
      saveReport(execution, { repository, pr, runId, startedAt, finishedAt: new Date().toISOString(),
        ...request, main, comparison, controller, workflowSha256: workflowDigest, platform, ci: true,
        plan, commands: execution.results, omissions: execution.omissions,
        commitCheck: execution.results.find(({ step }) => step === "commit check")?.exitCode,
        headedSmoke: execution.results.find(({ step }) => step === "headed-smoke tests")?.exitCode,
        logLocation: join(evidence, "run.log"), verdict,
      })
    }

    async function recheck(label: string): Promise<void> {
      const current: PullRequest = readPullRequest(pr)
      const remote = (await git(label, root, "ls-remote", "--exit-code", "origin", mainRef)).trim()
      if (current.head !== request.head || current.target !== request.target || current.branch !== request.branch ||
          remote !== `${main}\t${mainRef}`) {
        throw new Error("PR head, target or origin/main changed; rerun local CI")
      }
    }

    try {
      publishStatus(request.head, runId, "pending")
      pending = true
      execution.log(`Run ${runId} for PR ${pr}, CI=true, H=${request.head}, B=${request.target}\n`)
      const origin = (await git("origin", root, "remote", "get-url", "origin")).trim()
      if (!safeOrigin(origin)) throw new Error("origin must refer to the Review Desk repository on GitHub")
      controller = sha((await git("controller revision", root, "rev-parse", "HEAD")).trim(), "controller")
      if (await git("controller cleanliness", root, "status", "--porcelain", "--untracked-files=all") !== "") {
        throw new Error("local CI requires a clean controller checkout")
      }
      platform = (await execution.run("platform", root, ["uname", "-srm"])).trim()
      if (!platform.startsWith("Linux ")) throw new Error("local CI requires a compatible Linux runner")
      const account = process.env.REVIEW_DESK_CI_USER ?? ""
      if (!/^[a-z_][a-z0-9_-]*$/u.test(account)) throw new Error("set REVIEW_DESK_CI_USER to the isolated Linux worker account")
      const uid = (await execution.run("resolve worker user", root, ["id", "-u", account])).trim()
      if (!/^[1-9][0-9]*$/u.test(uid) || Number(uid) === process.getuid?.()) {
        throw new Error("local CI worker must run as a separate non-root user")
      }
      await git("initialize history", root, "init", "--bare", staging)
      await git("fetch main and pull request", staging, "fetch", "--no-tags", origin,
        `+${mainRef}:${mainRef}`, `+refs/pull/${pr}/head:refs/heads/candidate`)
      main = sha((await git("fetched main", staging, "rev-parse", mainRef)).trim(), "origin/main")
      if (controller !== main) {
        const authorization = join(state, "approved-controller")
        if (controller !== request.head || readFileSync(authorization, "utf8").trim() !== `${pr} ${request.head}`) {
          throw new Error("use fetched main or the owner-authorized controller for this exact transition PR and head")
        }
      }
      if (sha((await git("fetched head", staging, "rev-parse", "refs/heads/candidate")).trim(), "fetched head") !== request.head) {
        throw new Error("PR head changed during fetch")
      }
      await git("verify target commit", staging, "cat-file", "-e", `${request.target}^{commit}`)
      comparison = sha((await git("comparison base", staging, "merge-base", main, request.head)).trim(), "merge base")
      execution.log(`M=${main}, C=${comparison}, controller=${controller}, workflow=${workflowDigest}, platform=${platform}\n`)
      verifyWorkflow(await git("read candidate workflow", staging, "show", `${request.head}:${workflowPath}`))

      const work = join(temporary, "worker")
      const bundle = join(temporary, "history.bundle")
      await git("export credential-free history", staging, "bundle", "create", bundle, "--all")
      chmodSync(staging, 0o700)
      chmodSync(bundle, 0o600)
      chmodSync(temporary, 0o1733)
      const isolated = new Worker(account, work, `unix:///run/user/${uid}/docker.sock`)
      await execution.run("create isolated worker directory", temporary, ["mkdir", "-m", "700", work], { worker: isolated })
      worker = isolated
      await worker.prepare(execution)
      const workerBundle = join(work, "history.bundle")
      await execution.run("transfer credential-free history", work, ["dd", `of=${workerBundle}`, "status=none"], {
        worker, input: readFileSync(bundle),
      })
      plan = await executeWorkflow(execution, worker, workerBundle, {
        ...request, main, comparison, versionPr: request.branch === "release-please--branches--main",
      })
      await recheck("verify run revisions")
      passed = true
    } catch (error) {
      problem = error
    } finally {
      try {
        persist(passed ? "success" : problem instanceof CheckFailed ? "failure" : "error")
      } catch (error) {
        passed = false
        problem = new Error(`could not retain local CI evidence at ${evidence}`, { cause: error })
      }
      if (worker) {
        try {
          await execution.run("clean worker directory", temporary,
            ["rm", "-rf", "--", worker.folder], { worker, cleanup: true })
        } catch (error) {
          problem = error
          passed = false
        }
      }
      try {
        rmSync(temporary, { recursive: true, force: true })
      } catch (error) {
        problem = error
        passed = false
      }
    }

    try {
      if (interruption.signal.aborted) {
        problem = interruption.signal.reason
        passed = false
      }
      if (!passed) throw problem
      if (main === undefined) throw new Error("origin/main was not resolved")
      persist("success")
      publishStatus(request.head, runId, "success")
      await recheck("verify before merge")
      interruption.signal.throwIfAborted()
    } catch (error) {
      const verdict: Status = error instanceof CheckFailed ? "failure" : "error"
      try {
        execution.log(`Run failed: ${String(error)}\n`)
        persist(verdict)
      } catch {
        if (pending) publishStatus(request.head, runId, "error")
        throw new Error(`could not retain local CI evidence at ${evidence}`, { cause: error })
      }
      if (pending) publishStatus(request.head, runId, verdict)
      throw new Error(execution.sanitize(String(error)), { cause: error })
    }

    return await finish({ ...request, main, runId, evidence })
  } finally {
    try {
      if (temporary) rmSync(temporary, { force: true, recursive: true })
    } finally {
      process.off("SIGINT", interrupt)
      process.off("SIGTERM", interrupt)
      rmSync(lock, { recursive: true })
    }
  }
}

if (import.meta.main) {
  try {
    const pr = prNumber(process.argv.slice(2), "local-ci")
    await localCi(pr, ({ head, runId, evidence }) => console.log(`Local CI ${runId} passed for ${head}. Evidence: ${evidence}`))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
