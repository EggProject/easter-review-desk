import { ci, controller as policy } from "../config.ts"
import { appendFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join, relative, resolve, sep } from "node:path"
import { mergePr } from "./merge-pr.ts"
import { Execution, startCommand } from "./local-ci-execution.ts"
import { discoverVersion, releaseVersion, versionPrefix } from "./version-pr.ts"
import { ghJson, record, repository, sha } from "./local-ci-status.ts"
import { mainRef, safeOrigin, withLocalCiLock } from "./local-ci.ts"

const root = resolve(import.meta.dirname, "../../..")
const declaration: unknown = JSON.parse(readFileSync(join(root, ci.root.testKit, ci.planner.manifest), "utf8"))
const version: unknown = record(declaration) && record(declaration.devDependencies)
  ? Reflect.get(declaration.devDependencies, policy.releasePackage) : undefined
if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/u.test(version)) throw new Error("Invalid release dependency pin")
const releasePaths = policy.releasePaths
const phases = policy.phases
const controllerRoot = basename(resolve(import.meta.dirname, "../.."))
const recoveryCommand = (workflowRoot: string) => `bun ${workflowRoot}/scripts/commits/local-ci-release.ts`

interface ProcessResult {
  stdout: string
  stderr: string
  exitCode: number | null
  signal: NodeJS.Signals | null
}

type Phase = "version PR" | "verify release" | "prepare" | "workflow layout" | "resolve CLI" | "authenticate" | typeof phases[number] | "cleanup" | "release log"
type ReleaseOutcome =
  | { kind: "completed" | "hosted"; log: string }
  | { kind: "failed"; phase: Phase; detail: string; log: string; exitCode: number | null; signal: NodeJS.Signals | null }

function capture(
  command: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal,
): Promise<ProcessResult> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const child = startCommand(command, args, cwd, env, signal)
    let stdout = ""
    let stderr = ""
    let failed = false
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk })
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk })
    child.on("error", () => { failed = true })
    child.on("close", (exitCode, signal) => {
      if (failed && exitCode === null && signal === null) reject(new Error("could not start process"))
      else resolve({ stdout, stderr, exitCode, signal })
    })
  })
}

function releaseLayout(tree: string): "hosted" | "local" {
  const entries = tree.split("\0")
  if (entries.pop() !== "" || entries.length !== 1) {
    throw new Error("ambiguous release workflow layout; expected exactly one release workflow")
  }
  const [, path] = /^100(?:644|755) blob [0-9a-f]{40}\t([^\n]+)$/u.exec(entries[0] ?? "") ?? []
  if (path === releasePaths[0]) return "hosted"
  if (path === releasePaths[1]) return "local"
  throw new Error("release workflow must be a tracked regular file")
}

interface MergeSource {
  readonly controller: string
  readonly version?: string
  readonly landed: string
  readonly head: string
  readonly origin: string
}

export async function runRelease(evidence: string, signal: AbortSignal, source?: MergeSource): Promise<ReleaseOutcome> {
  const log = join(evidence, "release.log")
  const sanitizer = new Execution(evidence, signal)
  let phase: Phase = "release log"
  let logCreated = false
  let scratch: string | undefined
  let token = ""
  let exitCode: number | null = null
  let childSignal: NodeJS.Signals | null = null
  const sanitize = (text: string) => {
    const output = sanitizer.sanitize(token ? text.replaceAll(token, "[redacted]") : text)
    return token ? output.replaceAll(token, "[redacted]") : output
  }
  const write = (text: string) => {
    try {
      appendFileSync(log, sanitize(text) + "\n", { mode: 0o600 })
    } catch {
      phase = "release log"
      throw new Error("could not write release log")
    }
  }
  const remember = (result: ProcessResult) => {
    exitCode = result.exitCode
    childSignal = result.signal
    return childSignal ?? exitCode ?? "unavailable"
  }
  const { REVIEW_DESK_CI_STATUS_TOKEN: _statusToken, ...controllerEnv } = process.env
  const git = async (cwd: string, ...args: string[]) => {
    const result = await capture("git", ["-c", "core.hooksPath=/dev/null", ...args], cwd, controllerEnv, signal)
    if (result.exitCode !== 0) throw new Error("git " + args[0] + " failed: " + remember(result) + " " + sanitize(result.stderr))
    return result.stdout
  }
  const layout = async (cwd: string, revision: string) =>
    releaseLayout(await git(cwd, "ls-tree", "-z", revision, "--", ...releasePaths))

  async function release(): Promise<"hosted" | "completed"> {
    try {
      writeFileSync(log, "", { flag: "wx", mode: 0o600 })
    } catch {
      throw new Error("could not create release log")
    }
    logCreated = true
    phase = "prepare"
    const revision = source?.landed ?? sha((await git(root, "rev-parse", "HEAD")).trim(), "controller")
    write("release-please " + version + " " + repository + " main " + revision)
    if (!source && await git(root, "status", "--porcelain", policy.clean) !== "") {
      throw new Error("release recovery requires a clean controller checkout")
    }
    const origin = source?.origin ?? (await git(root, "remote", "get-url", policy.remote)).trim()
    if (!safeOrigin(origin)) throw new Error("origin must refer to the Review Desk repository on GitHub")
    if ((await git(root, "ls-remote", "--exit-code", policy.remote, mainRef)).trim() !== revision + "\t" + mainRef) {
      throw new Error("origin/main changed; recover from freshly fetched trusted main")
    }

    phase = "workflow layout"
    if (source) {
      scratch = privateTemporaryDirectory()
      const history = join(scratch, "history.git")
      await git(root, "init", policy.bare, history)
      await git(history, "fetch", `--depth=${policy.historyDepth}`, policy.noTags, origin, revision, source.head, source.controller)
      const candidate = await layout(history, source.head)
      const landed = await layout(history, revision)
      if (candidate !== landed) throw new Error("candidate and landed release workflow layouts differ")
      if (landed === "hosted") return "hosted"
    } else if (await layout(root, revision) === "hosted") return "hosted"

    phase = "verify release"
    const subject = source ? "" : (await git(root, "log", "-1", "--format=%s", revision)).trim()
    const terminal = source?.version ?? (subject.startsWith(versionPrefix) ? releaseVersion(subject) : undefined)
    async function published(tag: string) {
      const ref = "refs/tags/" + tag
      const refs = (await git(root, "ls-remote", policy.remote, ref, ref + "^{}")).trim()
      const lines = refs.split("\n")
      const resolved = lines.find(line => line.endsWith("\t" + ref + "^{}")) ?? lines[0]
      if (refs && resolved !== revision + "\t" + ref && resolved !== revision + "\t" + ref + "^{}") {
        throw new Error("wrong tag target for " + tag)
      }
      const [owner, name] = repository.split("/")
      const query = `query($tag: String!) {
        repository(owner: "${owner}", name: "${name}") {
          release(tagName: $tag) { tagName isDraft tagCommit { oid } }
        }
      }`
      const response = await ghJson(["api", "graphql", policy.hostname, policy.host, "-f", "query=" + query, "-f", "tag=" + tag], process.env, signal)
      if (!record(response) || response.errors || !record(response.data) || !record(response.data.repository)) {
        throw new Error("invalid release response")
      }
      const { release } = response.data.repository
      if (release === null) return false
      if (!record(release) || release.tagName !== tag || release.isDraft !== false || !refs ||
          !record(release.tagCommit) || release.tagCommit.oid !== revision) {
        throw new Error("cannot confirm published " + tag)
      }
      write(`Verified https://${policy.host}/` + repository + "/releases/tag/" + tag + " at " + revision)
      return true
    }
    if (terminal && await published("v" + terminal)) return "completed"

    phase = "resolve CLI"
    const installed = join(root, ci.root.testKit, "node_modules", policy.releasePackage)
    const pkg: unknown = JSON.parse(readFileSync(join(installed, ci.planner.manifest), "utf8"))
    if (!record(pkg) || pkg.version !== version || pkg.bin !== policy.releaseBin) {
      throw new Error("expected the frozen release-please installation at version " + version)
    }
    const cli = join(installed, pkg.bin)
    if (!statSync(cli).isFile()) throw new Error("release-please executable is missing")

    phase = "authenticate"
    const auth = await capture("gh", ["auth", "token", policy.hostname, policy.host], root, controllerEnv, signal)
    token = auth.stdout.trim()
    if (auth.exitCode !== 0) throw new Error("could not obtain the owner GitHub token: " + remember(auth))
    if (!token) throw new Error("owner GitHub token is empty")
    scratch ??= privateTemporaryDirectory()
    const tokenFile = join(scratch, "token")
    writeFileSync(tokenFile, token, { mode: 0o600, flag: "wx" })

    for (const command of terminal ? phases.slice(0, 1) : phases) {
      phase = command
      exitCode = null
      childSignal = null
      write("Starting " + command)
      const result = await capture("node", [cli, command, policy.repoUrl, repository, policy.target, policy.branch,
        policy.configFile, policy.releaseConfig, policy.manifestFile, policy.manifest,
        "--token", tokenFile], root, { PATH: process.env.PATH }, signal)
      write(command + " exit " + remember(result) + "\n" + result.stdout + "\n" + result.stderr)
      if (result.exitCode !== 0) throw new Error(command + " did not complete successfully")
      signal.throwIfAborted()
    }
    if (terminal) {
      phase = "verify release"
      if (!await published("v" + terminal)) throw new Error("missing release v" + terminal)
      return "completed"
    }

    phase = "version PR"
    exitCode = null
    const expected = await discoverVersion(revision, signal, "local")
    if (!expected) {
      write("No open version PR")
      return "completed"
    }
    write("Version PR #" + expected.pr + " " + expected.head + " on " + revision)
    let controller = source?.controller ?? revision
    let merge = mergePr
    if (controller !== revision && await git(join(scratch, "history.git"), "diff", "--name-only",
      controller, revision, "--", policy.scripts, policy.commitlint, ci.planner.lockfile, ci.planner.manifest, join(ci.root.testKit, ci.planner.manifest))) {
      const checkout = join(scratch, "controller")
      await git(root, "init", checkout)
      await git(checkout, "remote", "add", policy.remote, origin)
      await git(checkout, "fetch", policy.noTags, policy.remote, mainRef)
      if ((await git(checkout, "rev-parse", "FETCH_HEAD")).trim() !== revision) throw new Error("fresh main changed")
      await git(checkout, "checkout", "--detach", revision)
      const install = await capture("bun", ["install", policy.frozen, policy.ignoreScripts], checkout,
        { PATH: process.env.PATH, HOME: scratch, TMPDIR: scratch }, signal)
      if (install.exitCode !== 0) throw new Error("fresh controller installation failed: " + remember(install))
      signal.throwIfAborted()
      const fresh: typeof import("./merge-pr.ts") = await import(join(checkout, policy.scripts, "commits/merge-pr.ts"))
      merge = fresh.mergePr
      controller = revision
    }
    const result = await merge(expected.pr, { controller, state: dirname(evidence), signal, expected })
    if (result !== 0) throw new Error("version PR release failed")
    write("Version PR #" + expected.pr + " completed")
    return "completed"
  }

  try {
    let kind: "hosted" | "completed"
    let failure: unknown
    try {
      kind = await release()
    } catch (error) {
      failure = error
      throw error
    } finally {
      try {
        if (scratch) rmSync(scratch, { recursive: true, force: true })
      } catch {
        phase = "cleanup"
        throw new Error(`could not remove private release workspace ${scratch ?? ""}` +
          (failure === undefined ? "" : ` following ${String(failure)}`))
      }
    }
    if (kind === "hosted") write("Skipped local release: landed main uses the hosted .github release workflow")
    return { kind, log }
  } catch (error) {
    let detail = sanitize(String(error))
    try {
      if (logCreated) write("Release failed in " + phase + ": " + detail)
    } catch {
      detail += "; could not retain release evidence"
    }
    return { kind: "failed", phase, detail, log, exitCode, signal: childSignal }
  }
}

function privateTemporaryDirectory(): string {
  const parent = realpathSync(tmpdir())
  const location = relative(realpathSync(root), parent)
  if (location === "" || (location !== ".." && !location.startsWith(".." + sep))) {
    throw new Error("release temporary directory must be outside the repository")
  }
  return mkdtempSync(join(parent, "review-desk-release-"))
}

export function reportRelease(outcome: ReleaseOutcome, merge?: { landed: string; workflowRoot: string }): number {
  if (outcome.kind === "failed") {
    const context = merge ? "Merged as " + merge.landed + ". " : ""
    console.error(context + "Release failed in " + outcome.phase + ": " + outcome.detail +
      ". Release evidence: " + outcome.log + ". Recover from freshly fetched main with " +
      recoveryCommand(merge?.workflowRoot ?? controllerRoot))
    return 2
  }
  console.log((outcome.kind === "hosted" ? "Skipped local release: hosted .github layout." : "Local release completed.") +
    " Release evidence: " + outcome.log)
  return 0
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 2) throw new Error("usage: " + recoveryCommand(controllerRoot))
    process.exitCode = await withLocalCiLock(root, async (state, signal) =>
      reportRelease(await runRelease(mkdtempSync(join(state, "release-")), signal)))
  } catch (error) {
    console.error("Release recovery failed: " + String(error))
    process.exitCode = 2
  }
}
