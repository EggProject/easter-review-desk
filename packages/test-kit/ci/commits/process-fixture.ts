import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join, resolve } from "node:path"
import { afterAll } from "@effect/vitest"
import { Effect } from "effect"

export const scripts = resolve(import.meta.dirname, "../../../../_github/scripts/commits")

export function withProcessFixture(use: (root: string) => void | Promise<void>): Effect.Effect<void> {
  return Effect.promise(async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "review-desk-commits-")))
    try {
      await use(root)
    } finally {
      rmSync(root, { force: true, recursive: true })
    }
  })
}

export function run(command: string, args: readonly string[], cwd: string, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
  if (result.status === null) {
    const reason = result.error?.message ?? result.signal ?? "no exit status"
    throw new Error(`could not run ${command}: ${reason}`)
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

type CandidateLayout = "_github" | ".github" | "both" | "neither"

let bunExecutable: string | undefined
function bun(): string {
  bunExecutable ??= run("bun", ["--print", "process.execPath"], process.cwd()).stdout.trim()
  return bunExecutable
}

let commandFolder: string | undefined
function commands(root: string, launcher: string): { readonly tools: string; readonly docker: string } {
  if (commandFolder === undefined) {
    const folder = mkdtempSync(join(realpathSync(tmpdir()), "review-desk-commands-"))
    try {
      mkdirSync(join(folder, "tools"))
      mkdirSync(join(folder, "docker"))
      for (const command of ["gh", "git", "uname", "bun", "bunx", "node", "mkdir", "find", "probe", "docker"]) {
        const path = join(folder, command === "docker" ? "docker" : "tools", command)
        writeFileSync(path, `#!${bun()}\nconst command = ${JSON.stringify(command)}\n${launcher}`, { mode: 0o755 })
      }
      commandFolder = folder
    } finally {
      if (commandFolder === undefined) rmSync(folder, { force: true, recursive: true })
    }
  }
  // PATH survives even the controller's minimal release environment.
  const tools = join(root, "tools")
  symlinkSync(join(commandFolder, "tools"), tools)
  return { tools, docker: join(commandFolder, "docker") }
}

afterAll(() => {
  if (commandFolder !== undefined) rmSync(commandFolder, { force: true, recursive: true })
  commandFolder = undefined
})

interface PullRequestView {
  readonly headRefOid?: string
  readonly baseRefOid?: string
  readonly headRefName?: string
}

export function localCiFixture(root: string, scenario = "", layout: CandidateLayout = "_github",
  views: readonly PullRequestView[] = []) {
  const head = "a".repeat(40)
  const target = scenario.startsWith("version") ? "c".repeat(40) : "b".repeat(40)
  const main = scenario === "bootstrap" || scenario === "wrong-approval"
    ? "249aa1a7b073b249cd8f3177f568111eea1daddb" : "c".repeat(40)
  const comparison = scenario.startsWith("version") ? main : "d".repeat(40)
  const merged = "e".repeat(40)
  const state = join(root, ".local/state/review-desk/local-ci")
  const calls = join(root, "calls")
  const workflow = readFileSync(new URL("../../../../_github/workflows/ci.yml", import.meta.url), "utf8")
  const credentials = {
    GH_TOKEN: "fake-merge-token",
    GH_ENTERPRISE_TOKEN: "fake-enterprise-token",
    GITHUB_TOKEN: "fake-github-token",
    GITHUB_ENTERPRISE_TOKEN: "fake-github-enterprise-token",
    REVIEW_DESK_CI_STATUS_TOKEN: "fake-status-token",
    SSH_AUTH_SOCK: "fake-agent-socket",
    GIT_CONFIG_KEY_0: "http.extraHeader",
    GIT_CONFIG_VALUE_0: "fake-git-header",
    DOCKER_AUTH_CONFIG: "fake-registry-credential",
    NPM_TOKEN: "fake-npm-token",
  }
  const ownerGh = join(root, "owner-gh")
  const releaseToken = createHash("sha256").update(root).digest("hex")
  const trustedRoot = resolve(scripts, "../../..")
  const cli = join(trustedRoot, "packages/test-kit/node_modules/release-please/build/src/bin/release-please.js")
  const authCall = '["gh","auth","token","--hostname","github.com"]'
  const ownerDocker = join(root, ".docker")
  mkdirSync(ownerGh)
  mkdirSync(join(ownerDocker, "run"), { recursive: true })
  writeFileSync(join(ownerDocker, "run/docker.sock"), "")
  if (["bootstrap", "expired", "wrong-approval"].includes(scenario)) {
    mkdirSync(state, { recursive: true, mode: 0o700 })
    writeFileSync(join(state, "approved-controller"), `17 ${scenario === "wrong-approval" ? merged : head}`)
  }
  writeFileSync(join(ownerGh, "hosts.yml"), "fake-authenticated-gh-session")
  writeFileSync(join(ownerDocker, "config.json"), '{"credsStore":"fake-owner-helper"}')
  if (scenario === "older") {
    const prior = join(state, "run-previous")
    mkdirSync(prior, { recursive: true, mode: 0o700 })
    writeFileSync(join(prior, "report.json"), JSON.stringify({
      head, target, main, comparison, pr: "17", runId: "run-previous", verdict: "success",
    }))
  }
  const launcher = `
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cpSync, appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { delimiter, dirname, join, relative, sep } from "node:path"
let { root, tools, state, calls, head, target, main, comparison, merged, workflow, scenario, layout, credentials, ownerGh,
  trustedRoot, cli, authCall, views } = (await import(join(dirname(process.env.PATH.split(delimiter)[0]), "fixture.mjs"))).default
const releaseToken = createHash("sha256").update(root).digest("hex")
const args = process.argv.slice(2)
const workflowPaths = [".github/workflows/ci.yml", "_github/workflows/ci.yml"]
const present = workflowPaths.filter((path) => layout === "both" || path.startsWith(layout + "/"))
const scripts = "_github/scripts"
const selector = scripts + "/affected/select.ts"
const browserPlanner = scripts + "/affected/browser-plan.ts"
const checker = scripts + "/commits/check.mts"
const rootCheck = scripts + "/check/run.ts"
const noInstall = scenario.startsWith("auto") || ["bootstrap", "override", "retargeted", "bad-title", "empty-title",
  "title-target-changed", "title-head-changed", "foreign", "late-log", "no-install", "head-changed", "target-changed", "main-changed", "target-branch-changed",
  "status-failed", "evidence-failed", "merged-state", "merged-sha", "merge-race", "docker-unavailable",
  "github-release-failure"].includes(scenario) || scenario.startsWith("release-")
const emptyGroups = ["workflow-parallel", "test-kit", "omitted", "turbo-missing", "turbo-extra", "turbo-hit", "older", "hosted", "root-only", "commit-failed", "missing-tool", "interrupted"].includes(scenario)
const out = (value) => process.stdout.write(typeof value === "string" ? value : JSON.stringify(value))
const fail = (message) => { process.stderr.write(message); process.exit(1) }
const log = (entry) => appendFileSync(calls, entry + "\\n")
if (args.some((arg) => [releaseToken, ...Object.values(credentials)].some((value) => arg.includes(value)))) {
  fail("credential in command arguments")
}
log(JSON.stringify([command, ...args]))
const is = (...prefix) => prefix.every((value, index) => args[index] === value)
const [runFolder, workerFolder] = relative(root, process.cwd()).split(sep)
const validating = runFolder.startsWith("review-desk-ci-") && workerFolder === "worker"
const recovery = existsSync(join(root, "recovering"))
const marker = (name) => join(root, name)
const seen = (name) => existsSync(marker(name))
const mark = (name) => writeFileSync(marker(name), "")
const automatic = scenario.startsWith("auto")
const direct = scenario.startsWith("version")
const second = seen("discovered")
const terminal = seen("terminal")
const fresh = process.cwd().endsWith("/controller") && runFolder.startsWith("review-desk-release-")
if (second) {
  main = target = scenario === "auto-after-discovery" ? "2".repeat(40) : merged
  if (!["auto-unchanged", "auto-stale"].includes(scenario)) comparison = merged
  merged = "f".repeat(40)
  head = "1".repeat(40)
}
const version = second || direct
const next = scenario === "version-invalid" ? "1.02.3" : scenario === "version-down" ? "1.0.0" : "1.2.3"
const title = "chore(main): release " + next
if (command === "bun" && fresh) {
  if (!seen("checked-out-main") || !is("install", "--frozen-lockfile", "--ignore-scripts") || process.env.GH_TOKEN || !seen(".local/state/review-desk/local-ci/merge.lock")) fail("unsafe install")
  symlinkSync(join(trustedRoot,"node_modules"), "node_modules")
  mkdirSync("packages/test-kit", {recursive:true})
  symlinkSync(join(trustedRoot,"packages/test-kit/node_modules"), "packages/test-kit/node_modules")
  symlinkSync(join(trustedRoot,"commitlint.config.mjs"), "commitlint.config.mjs")
  cpSync(join(trustedRoot,"_github/scripts"), "_github/scripts", {recursive:true})
  process.exit(0)
}
if (command === "node" && (args[0] === cli || fresh && args[0] === join(process.cwd(),relative(trustedRoot,cli)))) {

  const [, phase, ...options] = args
  const tokenFile = options.at(-1)
  const expected = ["--repo-url", "EggProject/easter-review-desk-mcp", "--target-branch", "main",
    "--config-file", "release-please-config.json", "--manifest-file", ".release-please-manifest.json", "--token", tokenFile]
  if (validating || !["github-release", "release-pr"].includes(phase) || (!fresh && process.cwd() !== trustedRoot) ||
    JSON.stringify(options) !== JSON.stringify(expected) || !tokenFile.startsWith(join(root, "review-desk-release-")) ||
    Object.keys(credentials).some((name) => process.env[name] !== undefined) ||
    (statSync(tokenFile).mode & 0o777) !== 0o600 || (statSync(dirname(tokenFile)).mode & 0o777) !== 0o700 ||
    !existsSync(join(state, "merge.lock")) || readFileSync(tokenFile, "utf8") !== releaseToken) {
    fail("invalid release process boundary")
  }
  log("verified private release token file for " + phase)
  if (phase === "release-pr" && ["auto-created","auto-updated"].includes(scenario)) out(scenario)
  else out("No release changes\\nrelease stdout " + releaseToken)
  process.stderr.write("release stderr " + releaseToken)
  if (terminal && phase === "github-release") {
    if (seen("published")) fail("duplicate release")
    if (scenario === "auto-interrupt" && !recovery) process.exit(23)
    if (scenario !== "version-missing") mark("published")
    if (scenario === "auto-lost" && !recovery) process.exit(23)
  }
  if (scenario === "release-signal") process.kill(process.pid, "SIGTERM")
  if (scenario === "release-interrupted" || scenario === "release-hangup") {
    process.kill(process.ppid, scenario === "release-hangup" ? "SIGHUP" : "SIGTERM")
    await new Promise(() => setTimeout(() => process.exit(24), 5_000))
  }
  if (scenario === "release-lock-lost") {
    rmSync(join(state, "merge.lock"), { recursive: true })
    process.exit(23)
  }
  if ((!recovery && scenario === phase + "-failure") || scenario === "recovery-failure") process.exit(23)
  process.exit(0)
}
if (validating || !["gh", "git", "uname"].includes(command)) {
  const worker = join(root, runFolder, "worker")
  const env = process.env
  const state = dirname(env.HOME ?? "")
  const dockerConfig = join(state, "docker")
  const ghConfig = join(state, "gh")
  const needsDocker = command === "docker" || (command === "bun" && (is("run", "browser") || is("-e")))
  if ((env.DOCKER_HOST !== undefined) !== (process.platform === "darwin" && needsDocker)) process.exit(77)
  if (command === "bunx" && args.includes("--affected") || is("run", selector) && args[2] !== "--plan") {
    log(JSON.stringify(["scm", env.TURBO_SCM_BASE, env.TURBO_SCM_HEAD]))
  }
  if (!validating || (statSync(join(root, runFolder)).mode & 0o077) !== 0 ||
    Object.keys(credentials).some((name) => env[name] !== undefined) || env.GIT_CONFIG_COUNT !== undefined ||
    env.CI !== "true" || dirname(state) !== join(worker, ".jobs") ||
    env.XDG_CONFIG_HOME !== join(state, "home/.config") || env.TMPDIR !== join(state, "tmp") ||
    env.BUN_INSTALL_CACHE_DIR !== join(state, "bun") || env.TURBO_CACHE_DIR !== join(state, "turbo") ||
    env.GH_CONFIG_DIR !== ghConfig || existsSync(join(ghConfig, "hosts.yml")) ||
    env.DOCKER_CONFIG !== dockerConfig || env.GIT_CONFIG_NOSYSTEM !== "1" || env.GIT_CONFIG_GLOBAL !== "/dev/null" ||
    readFileSync(join(dockerConfig, "config.json"), "utf8").includes("fake-owner-helper")) {
    process.stderr.write("validation process inherited credentials or used a non-disposable configuration")
    process.exit(79)
  }
  log(command === "probe" ? "credential-free descendant" : "credential-free " + command)
  if (command !== "probe") log("job state " + state)
}
if (command === "gh") {
  const publishing = is("api", "--method", "POST")
  if (process.env.GH_TOKEN !== (publishing ? credentials.REVIEW_DESK_CI_STATUS_TOKEN : credentials.GH_TOKEN) ||
      process.env.GH_CONFIG_DIR !== ownerGh || readFileSync(join(ownerGh, "hosts.yml"), "utf8") !== "fake-authenticated-gh-session") {
    process.exit(78)
  }
  if (publishing) log("trusted publisher authenticated")
  if (JSON.stringify([command, ...args]) === authCall) {
    if (scenario === "release-auth-error") fail("auth stderr " + releaseToken)
    if (scenario !== "release-empty-token") out(releaseToken + "\\n")
  } else if (is("api", "graphql")) {
    if (args.some(arg => arg.includes("refs/heads/release-please--branches--main"))) {
      if (!is("api","graphql","--hostname","github.com","-f") || !args[5].includes("viewer { login }") ||
          !args[5].includes("committer { user { login } }") || !args[5].includes('repository(owner: "EggProject", name: "easter-review-desk-mcp")')) fail("wrong branch query")
      const user = scenario === "auto-unlinked" ? null : {login: scenario.endsWith("-committer") ? "other" : "owner"}
      const target = {oid:scenario === "auto-ref" ? main : head, committer:{user}}
      out({data:{viewer:{login:"owner"},repository:{ref:{target}}}})
      process.exit(0)
    }
    if (!args.includes("tag=v1.2.3")) fail("wrong release query")
    const release = seen("published") ? {tagName:"v1.2.3",isDraft:false,
      tagCommit:{oid:scenario === "version-wrong-release" ? head : merged}} : null
    out({data:{repository:{release}}})
  } else if (is("pr","list")) {
    if (!is("pr","list","--repo","EggProject/easter-review-desk-mcp","--state","open","--head",
      "release-please--branches--main","--limit","2","--json") || !args[11].includes("author")) fail("wrong PR discovery")
    if (scenario === "auto-error" || scenario === "auto-resume" && !recovery) fail("discovery unavailable")
    if (!automatic && !direct) { out([]); process.exit(0) }
    if (!second && automatic) mark("discovered")
    const drift = seen("title-read")
    const item = {author:{login:scenario === "auto-author" ? "other" : "owner"}, number: automatic ? 18 : 17, headRefOid: drift && scenario === "auto-head" ? main : automatic ? "1".repeat(40) : head,
      baseRefOid: drift && scenario === "auto-target" ? head : automatic && !second ? "e".repeat(40) : main,
      headRefName: scenario === "auto-branch" ? "other" : "release-please--branches--main",
      baseRefName:"main", isCrossRepository: scenario === "auto-fork", isDraft: scenario === "auto-draft",
      labels: drift && scenario === "auto-label" ? [] : [{name:"autorelease: pending"}],
      title: drift && scenario === "auto-title" ? "chore(main): release 1.2.4" : title}
    out(scenario === "auto-ambiguous" ? [item,item] : [item])
  } else if (is("pr", "view") && args.includes("state,mergeCommit")) {
    if (version) mark("terminal")
    if (scenario === "release-log-error") {
      const folder = readdirSync(state).find((name) => name.startsWith("run-"))
      mkdirSync(join(state, folder, "release.log"))
    }
    out({ state: scenario === "merged-state" || second && scenario === "auto-unconfirmed" ? "OPEN" : "MERGED", mergeCommit: { oid: scenario === "merged-sha" ? "bad" : merged } })
  } else if (is("pr", "view", second ? "18" : "17", "--repo", "EggProject/easter-review-desk-mcp", "--json", "title,body,headRefOid,headRefName,baseRefName,baseRefOid,mergeable")) {
    if (version) mark("title-read")
    const subject = version ? title : "fix(ci): preserve the user's resolution (#427)"
    out({ title: scenario === "bad-title" ? "missing type" : scenario === "empty-title" ? "" : subject,
      body: scenario === "override" ? "BEGIN_COMMIT_OVERRIDE\\nfeat: change type\\nEND_COMMIT_OVERRIDE" : "",
      baseRefName: scenario === "retargeted" ? "other" : "main",
      headRefName: version ? "release-please--branches--main" : scenario === "title-branch-changed" ? "replacement" : "feature",
      mergeable: scenario === "title-conflict" ? "CONFLICTING" : "MERGEABLE",
      headRefOid: scenario === "title-head-changed" ? merged : head,
      baseRefOid: scenario === "main-during-poll" ? main : ["title-target-changed", "title-conflict", "target-changed"].includes(scenario) ? merged : target })
  } else if (is("pr", "view")) {
    if (scenario === "api-error") fail("request failed " + credentials.GH_TOKEN)
    if (scenario === "invalid-json") { out(credentials.GH_TOKEN); process.exit(0) }
    const current = (existsSync(state) ? readdirSync(state, { recursive: true }) : []).some((name) => String(name).endsWith("report.json"))
    const read = readFileSync(calls, "utf8").split("\\n").filter((line) => line.startsWith('["gh","pr","view"')).length
    out({ state: scenario === "closed" ? "CLOSED" : "OPEN",
      mergeable: scenario === "main-during-poll" && read === 1 ? "UNKNOWN" : scenario === "conflict" ? "CONFLICTING" : "MERGEABLE",
      isDraft: scenario === "draft", isCrossRepository: scenario === "fork",
      baseRefName: current && scenario === "target-branch-changed" ? "other" : "main",
      baseRefOid: scenario === "main-during-poll" && read > 1 ? main : current && scenario === "target-changed" ? merged : target,
      headRefName: version ? "release-please--branches--main" : "feature",
      headRefOid: scenario === "invalid-sha" ? "bad" : current && scenario === "head-changed" ? merged : head,
      ...views[read - 1] })
  } else if (is("pr", "merge") && scenario === "merge-race") {
    process.stderr.write("head SHA did not match")
    process.exit(1)
  } else if (is("api", "--method", "POST")) {
    const description = args.find((item) => item.startsWith("description=")).slice(12)
    const result = args.find((item) => item.startsWith("state=")).slice(6)
    if (result === "pending" && readFileSync(join(state, "merge.lock"), "utf8") !== String(process.ppid)) {
      fail("missing controller PID in merge lock")
    }
    if (result === "success" && ["status-failed", "foreign"].includes(scenario)) {
      writeFileSync(join(root, "unconfirmed"), description)
      process.exit(1)
    }
    if (result === "pending" && scenario === "evidence-failed") {
      const folder = readdirSync(state).find((name) => name.startsWith("run-"))
      mkdirSync(join(state, folder, "report.json"))
    }
    out({ state: result, context: "local-ci", id: 1, description })
  } else if (is("api")) {
    out([{ context: "local-ci", state: "success", id: 2, creator: { login: "other" },
      description: scenario === "foreign" ? readFileSync(join(root, "unconfirmed"), "utf8") : "older manual status" }])
  } else if (is("run", "list") && scenario === "hosted") {
    out([{ headSha: head, conclusion: "success", status: "completed" }])
  }
} else if (command === "git") {
  const argv = args[0] === "-c" ? args.slice(2) : args
  const [action, ref, destination] = argv
  if (fresh && action === "checkout") {
    if (!second || ref !== "--detach" || destination !== main || argv.length !== 3) fail("expected landed main checkout")
    mark("checked-out-main")
  }
  if (action === "log") out(terminal ? title : "fix: ordinary")
  if (action === "diff" && ref === "--name-only") {
    if (argv.includes("_github/scripts")) {
      if (scenario === "auto-policy") out("_github/scripts/commits/version-pr.ts")
    } else if (scenario === "auto-stale") out("package.json")
    process.exit(0)
  }
  if (action === "diff") {
    const paths = [".release-please-manifest.json","CHANGELOG.md","package.json"]
    if (scenario === "version-lock") paths.push("bun.lock")
    if (scenario === "version-workspace") paths.push("apps/web/package.json")
    out(paths.map(path => ":100644 100644 aaaa bbbb M\\0" + path + "\\0").join(""))
  }
  if (action === "show" && !ref.endsWith("ci.yml")) {
    const updated = ref.startsWith(head)
    const value = updated ? next : "1.2.2"
    if (ref.endsWith("package.json")) out({version:value, name:updated && scenario === "version-edit" ? "changed" : "desk"})
    else if (ref.endsWith(".json")) out({".":updated && scenario === "version-mismatch" ? "2.0.0" : value})
    else out("# Changelog\\n\\n" + (updated ? "## [" + (scenario === "version-section" ? "1.2.4" : next) + "](https://github.com/EggProject/easter-review-desk-mcp/compare/v1.2.2...v" + next + ") (2026-12-17)\\n\\n* feature\\n\\n" : "") +
      (updated && scenario === "version-setext" ? "extra\\n---\\n\\n" : updated && scenario === "version-extra" ? "## extra\\n\\n" : "") + (updated && scenario === "version-history" ? "edited" : "## [1.2.2]"))
    process.exit(0)
  }
  if (action === "remote") out("https://github.com/EggProject/easter-review-desk-mcp.git\\n")
  if (action === "rev-parse" && argv.length === 4) out([head, main, "9".repeat(40)].join("\\n") + "\\n")
  else if (action === "rev-parse" && ref === "HEAD" && ["main-before-fetch", "main-during-poll"].includes(scenario)) out(target + "\\n")
  else if (action === "rev-parse") out((ref === "FETCH_HEAD" ? main : ref === "HEAD" && second && !recovery && !fresh ? (scenario === "auto-controller" ? head : "c".repeat(40)) : recovery && terminal ? merged : recovery && !second ? merged : ref === "refs/heads/candidate" ||
    (ref === "HEAD" && (args[0] !== "-c" || ["bootstrap", "expired", "wrong-approval"].includes(scenario))) ? head : main) + "\\n")
  if (action === "merge-base") out(comparison + "\\n")
  if (action === "status" && argv.includes("--branch")) out(scenario === "dirty-copy" && seen("cloned") ? "## HEAD (no branch)\\n?? stray\\n" : "## HEAD (no branch)\\n")
  if (action === "ls-tree" && argv.includes(".github/workflows/release.yml")) {
    const releasePaths = [".github/workflows/release.yml", "_github/workflows/release.yml"]
    const revision = argv[2]
    if (validating || (revision !== merged && revision !== head) ||
        JSON.stringify(argv) !== JSON.stringify(["ls-tree", "-z", revision, "--", ...releasePaths])) fail("invalid release tree query")
    const releaseLayout = scenario === "release-landed-both" && revision === merged ? "both"
      : scenario === "release-both" ? "both" : scenario === "release-neither" ? "neither"
      : scenario === "release-hosted" || (scenario === "release-drift" && revision === merged) ? ".github" : "_github"
    out(releasePaths.filter((path) => releaseLayout === "both" || path.startsWith(releaseLayout + "/"))
      .map((path) => "100644 blob " + head + "\\t" + path + "\\0").join(""))
  } else if (action === "ls-tree" || action === "show") {
    if (validating || relative(root, process.cwd()) !== join(runFolder, "history.git") ||
        !runFolder.startsWith("review-desk-ci-") || args[0] !== "-c" || args[1] !== "core.hooksPath=/dev/null") {
      fail("expected trusted candidate history")
    }
    if (action === "ls-tree") {
      if (JSON.stringify(argv) !== JSON.stringify(["ls-tree", "-z", head, "--", ...workflowPaths])) fail("unexpected tree query")
      if (scenario === "workflow-tree-error") fail("cannot inspect tree")
      if (scenario === "workflow-malformed") out("malformed tree entry\\0")
      else {
        const mode = scenario === "workflow-symlink" ? "120000 blob" : "100644 blob"
        out(present.filter((path) => argv.slice(4).includes(path)).map((path) => mode + " " + head + "\\t" + path + "\\0").join(""))
      }
    } else {
      const path = present.find((item) => ref === head + ":" + item)
      if (!path || argv.length !== 2) fail("unexpected workflow blob query")
      if (scenario === "workflow-read-error") fail("cannot read workflow blob")
      const contents = scenario === "workflow-crossed"
        ? workflow.replaceAll("_github/scripts/", ".github/scripts/") : workflow
      out(scenario === "workflow-command" ? contents.replace("bunx turbo run build", "bunx turbo run lint")
        : scenario === "workflow-parallel" ? contents
          .replace(/^        # One task kind at a time.*\\n.*\\n.*\\n/mu, "")
          .replace("bunx turbo run test --affected --concurrency=1", "bunx turbo run test --affected")
        : scenario === "workflow-condition" ? contents.replace("steps.select.outputs.tasks != ''", "steps.select.outputs.tasks == ''")
        : scenario === "workflow-browser" ? contents.replace("retain-on-failure", "off")
        : scenario === "workflow-byte"
          ? contents.slice(0, -1) + " " : contents)
    }
  }
  if (action === "ls-remote") {
    const complete = (existsSync(state) ? readdirSync(state, { recursive: true }) : []).some((name) => String(name).endsWith("report.json"))
    if (complete && scenario === "late-log") {
      const folder = readdirSync(state).find((name) => name.startsWith("run-"))
      const path = join(state, folder, "run.log")
      rmSync(path)
      mkdirSync(path)
    }
    if (argv.at(-1).startsWith("refs/tags/")) {
      if (seen("published") || ["auto-tag","version-wrong-tag"].includes(scenario)) out((scenario === "version-wrong-tag" ? head : merged) + "\\trefs/tags/v1.2.3\\n")
      process.exit(0)
    }
    const afterMerge = second ? terminal : readFileSync(calls, "utf8").includes("state,mergeCommit")
    out((second && scenario === "auto-main" && seen("title-read") || recovery && !second || afterMerge || (complete && scenario === "main-changed") ? merged : main) + "\\trefs/heads/main\\n")
  }
  if (action === "init") mkdirSync(destination ?? ref)
  if (action === "bundle") writeFileSync(destination, "")
  if (action === "clone") {
    if (!validating || !relative(root, argv.at(-2)).startsWith(runFolder + sep) || !argv.at(-2).endsWith(".bundle")) process.exit(79)
    const probe = spawnSync(join(tools, "probe"), [], { stdio: "inherit" })
    if (probe.status !== 0) process.exit(79)
    mkdirSync(join(argv.at(-1), "packages/test-kit"), { recursive: true })
    writeFileSync(join(argv.at(-1), "package.json"), JSON.stringify({ workspaces: ["packages/test-kit"] }))
    writeFileSync(join(argv.at(-1), "bun.lock"), "lock")
    mkdirSync(join(argv.at(-1), "scripts/browser"), { recursive: true })
    writeFileSync(join(argv.at(-1), "scripts/browser/index.ts"), "image input")
    mark("cloned")
  }
  if (action === "checkout" && scenario === "log-failed") {
    const folder = readdirSync(state).find((name) => name.startsWith("run-"))
    const path = join(state, folder, "run.log")
    rmSync(path)
    mkdirSync(path)
  }
} else if (command === "uname") {
  out("Darwin test arm64\\n")
} else {
  if (command === "bun" && !is("--version") && !is("install", "--frozen-lockfile") && !is("-e") &&
      !(is("run") && [selector, browserPlanner, rootCheck, "browser", "test:ci-browser"].includes(args[1]))) {
    fail("unexpected candidate Bun script")
  }
  const commitTarget = scenario === "main-during-poll" ? main : target
  if (command === "node" && !is("--version") && !is(checker, commitTarget, head)) fail("unexpected candidate Node script")
  if (command === "docker" && !is("info") && !is("image", "inspect") &&
      (!is("run") || JSON.stringify(args.slice(-4)) !== JSON.stringify(["--experimental-strip-types", checker, commitTarget, head]))) {
    fail("unexpected candidate Docker script")
  }
  if (command === "bun" && is("run", selector) && scenario === "missing-candidate-script") {
    process.stderr.write("missing candidate script " + selector)
    process.exit(127)
  }
  if (command === "mkdir") mkdirSync(args.at(-1), { recursive: true })
  if (command === "bun" && is("install", "--frozen-lockfile")) {
    mkdirSync("node_modules/.bun/tool/node_modules/tool", { recursive: true })
    writeFileSync("node_modules/.bun/tool/node_modules/tool/index.js", "tool")
    symlinkSync(".bun/tool/node_modules/tool", "node_modules/tool")
    mkdirSync("packages/test-kit/node_modules", { recursive: true })
  }
  if (command === "bunx" && is("turbo", "run")) {
    const ids = args.slice(2).filter((arg) => !arg.startsWith("--"))
    const node = (taskId) => ({ taskId, hash: createHash("sha256").update(taskId).digest("hex").slice(0, 16),
      directory: taskId.includes("test-kit") ? "packages/test-kit" : "apps/" + taskId.split("/")[1].split("#")[0],
      outputs: taskId.endsWith("#build") ? ["dist/**"] : [],
      dependencies: taskId === "@easter-review-desk-mcp/test-kit#browser:ci-browser-smoke" ? ["@scope/web#build"] : [] })
    if (args.includes("--dry=json")) {
      const closed = [...new Set([...ids, ...ids.flatMap((id) => node(id).dependencies)])]
      out({ turboVersion: "2.11.10", tasks: closed.map(node) })
    } else {
      if (!args.includes("--only") || !args.includes("--cache=local:w") || !args.includes("--summarize")) fail("unverified Turbo run")
      const executed = scenario === "turbo-missing" ? ids.slice(1) : scenario === "turbo-extra" ? [...ids, "@scope/server#test"] : ids
      for (const taskId of executed.filter((id) => id.endsWith("#build"))) {
        mkdirSync(join(node(taskId).directory, "dist"), { recursive: true })
        writeFileSync(join(node(taskId).directory, "dist/index.js"), taskId)
      }
      mkdirSync(".turbo/runs", { recursive: true })
      writeFileSync(join(".turbo/runs", Date.now() + "-" + Math.random() + ".json"), JSON.stringify({ turboVersion: "2.11.10",
        tasks: executed.map((taskId) => ({ ...node(taskId), execution: { exitCode: 0 },
          cache: { status: scenario === "turbo-hit" ? "HIT" : "MISS" } })) }))
    }
  }
  const imageId = "sha256:" + "7".repeat(64)
  if (command === "bun" && is("-e")) out(imageId)
  if (command === "docker" && is("image", "inspect")) out(imageId + (process.arch === "arm64" ? " linux/arm64" : " linux/amd64"))
  if (command === "docker" && is("info")) out("linux\\n")
  if (command === "bun" && is("--version")) out("1.4.5\\n")
  if (command === "node" && is("--version")) out("v26.13.1\\n")
  if (command === "node" && !is("--version") && ["commit-failed", "older", "hosted"].includes(scenario)) process.exit(1)
  if (command === "node" && !is("--version") && scenario === "missing-tool") process.exit(127)
  if (command === "node" && !is("--version") && scenario === "interrupted") process.kill(process.pid, "SIGTERM")
  if (command === "bun" && is("run", selector, "--plan")) {
    out(scenario === "bad-plan" ? "install maybe\\n" : noInstall ? "install false\\n" : "install true\\ncheck ci-affected\\n")
  } else if (command === "bun" && is("run", selector)) {
    out(scenario === "test-kit" ? "task @easter-review-desk-mcp/test-kit#test\\ncheck ci-affected\\n" : scenario === "root-only" ? "check ci-affected\\n"
      : scenario === "omitted" ? "task @scope/web#lint\\ntask @scope/web#test\\ntask @scope/web#typecheck\\ncheck ci-affected\\n"
      : ["turbo-missing", "turbo-extra", "turbo-hit", "exact"].includes(scenario) ? "task @scope/server#build\\ntask @scope/web#build\\ntask @scope/web#test\\ncheck ci-affected\\n"
      : "task @scope/web#test\\ncheck ci-affected\\n")
  }
  if (command === "bun" && is("run", browserPlanner)) {
    out(scenario === "invalid-matrix" ? { include: [{ id: 1, suites: "" }] }
      : emptyGroups ? { include: [] } : { include: [
        { id: 1, suites: "ci-browser-smoke video-marks", prerequisites: "@scope/web#build" },
        { id: 2, suites: "html-anchor", prerequisites: "" },
        { id: 3, suites: "image-pair", prerequisites: "" },
        { id: 4, suites: "inbox", prerequisites: "" },
      ] })
  }
  if (command === "bun" && is("run", "browser")) {
    const names = [args[2], ...args.slice(3).filter(arg => arg.startsWith("browser/")).map(arg => arg.split("/")[1])]
    const rootDir = "/repo/packages/test-kit/browser"
    const specs = names.map(id => ({ id, file: id + "/cart.SPEC.ts", ok: true, title: "cart",
      tests: [{ status: "expected", expectedStatus: "passed", results: [{ status: "passed", retry: 0, errors: [] }] }] }))
    if (!args.includes("--grep-invert")) specs.push({ ...specs[0], id: "headed", file: "ci-browser-smoke/extension.SPEC.ts",
      title: "the headed MV3 worker captures the reference colours and returns the request ID" })
    writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE.slice(6), JSON.stringify({
      config: { rootDir, projects: [{ testDir: rootDir, repeatEach: 1, retries: 0 }] },
      stats: { startTime: new Date().toISOString(), expected: specs.length, unexpected: 0, skipped: 0, flaky: 0 }, errors: [], suites: [{ specs }]
    }))
  }
  if (command === "bun" && is("run", "browser", "ci-browser-smoke")) {
    if (args.includes("--grep-invert")) {
      if (["browser-failed", "symlink"].includes(scenario)) process.exit(1)
    } else if (scenario !== "absent") {
      out("  " + (scenario === "skipped" ? "-" : "✓") +
        "  1 ci-browser-smoke/extension.SPEC.ts:13:1 › the headed MV3 worker captures the reference colours and returns the request ID (1s)\\n")
    }
  }
  if (command === "find" && ["browser-failed", "symlink"].includes(scenario)) {
    const folder = "browser-results/raw/ci-browser-smoke-example"
    mkdirSync(folder, { recursive: true })
    for (const [pattern, name, bytes] of [["trace.zip", "trace.zip", "trace"], ["*-diff.png", "cart-diff.png", "pixels"]]) {
      const path = join(folder, name)
      if (scenario === "symlink") symlinkSync(join(root, "calls"), path)
      else writeFileSync(path, bytes)
      if (args.includes(pattern) && args.includes("-print0")) out(path + "\\0")
    }
  }
}
`
  const { tools, docker } = commands(root, launcher)
  const data = { root, tools, state, calls, head, target, main, comparison, merged, workflow, scenario, layout, credentials, ownerGh,
    trustedRoot, cli, authCall, views }
  writeFileSync(join(root, "fixture.mjs"), `export default ${JSON.stringify(data)}`)
  writeFileSync(calls, "")
  function evidence(file: string): string {
    return readFileSync(join(state, readdirSync(state).find((name) => name.startsWith("run-") && name !== "run-previous") ?? "", file), "utf8")
  }
  let controller = scripts
  if (scenario === "omitted" || scenario === "release-missing-cli" || scenario === "lock-interruption") {
    controller = join(root, "controller/_github/scripts/commits")
    mkdirSync(controller, { recursive: true })
    symlinkSync(resolve(scripts, "../../../node_modules"), join(root, "controller/node_modules"))
    const tools = "packages/test-kit/node_modules"
    mkdirSync(join(root, "controller", tools), { recursive: true })
    for (const path of ["commitlint.config.mjs", `${tools}/@commitlint`]) {
      symlinkSync(join(trustedRoot, path), join(root, "controller", path))
    }
    symlinkSync(resolve(scripts, "../affected"), join(controller, "../affected"))
    for (const file of readdirSync(scripts).filter((name) => name.startsWith("local-ci") || name === "merge-pr.ts" || name === "version-pr.ts")) {
      const source = readFileSync(join(scripts, file), "utf8")
      writeFileSync(join(controller, file), file === "local-ci-workflow.ts" && scenario === "omitted"
        ? source.replace('const turboGates = ["build", "test", "typecheck", "lint"]', 'const turboGates = ["build", "test", "lint"]') : source)
    }
  }
  const invoke = (file: string, ...args: string[]) => {
    const entry = scenario === "lock-interruption" ? scripts : controller
    return run(bun(), [join(entry, file), ...args], root, {
      ...process.env, ...credentials, GIT_CONFIG_COUNT: "1",
      PATH: scenario === "docker-unavailable" ? tools : [tools, docker].join(delimiter), HOME: root, TMPDIR: root,
      GH_CONFIG_DIR: ownerGh, DOCKER_CONFIG: ownerDocker,
    })
  }
  return {
    head, target, main, comparison, merged, credentials, releaseToken, authCall,
    interruptLock: (after: string) => {
      if (controller === scripts) throw new Error("Lock interruption requires a disposable controller")
      const file = join(controller, "local-ci.ts")
      const source = readFileSync(file, "utf8")
      // Kill the child at a filesystem boundary without adding test hooks to the controller.
      writeFileSync(file, source.replace(after, after + '\n    process.kill(process.pid, "SIGKILL")'))
      try {
        return spawnSync(bun(), ["-e", `
          import { withLocalCiLock } from ${JSON.stringify(file)}
          await withLocalCiLock(${JSON.stringify(controller)}, async () => {})
        `], { cwd: root, env: { HOME: root }, encoding: "utf8" })
      } finally {
        writeFileSync(file, source)
      }
    },
    calls: () => readFileSync(calls, "utf8"),
    runs: () => readdirSync(state).filter(name => name.startsWith("run-")).map(name => ({
      name, report: readFileSync(join(state, name, "report.json"), "utf8"),
      log: readFileSync(join(state, name, "run.log"), "utf8"),
    })),
    report: () => evidence("report.json"),
    log: () => evidence("run.log"),
    releaseLog: () => evidence("release.log"),
    recoveryLog: () => readFileSync(join(state, readdirSync(state).find((name) => name.startsWith("release-")) ?? "", "release.log"), "utf8"),
    releaseProcesses: () => readFileSync(calls, "utf8").split("\n").filter((line) => line.startsWith(JSON.stringify(["node", cli]).slice(0, -1))),
    releaseWorkspaces: () => readdirSync(root).filter((name) => name.startsWith("review-desk-release-")),
    locked: () => existsSync(join(state, "merge.lock")),
    holdLock: (pid = process.pid) => {
      mkdirSync(join(state, "merge.lock"), { recursive: true, mode: 0o700 })
      writeFileSync(join(state, "merge.lock", String(pid)), String(pid))
    },
    artifact: (name: string) => evidence(`browser-1/ci-browser-smoke/ci-browser-smoke-example/${name}`),
    workspaces: () => readdirSync(root).filter((name) => name.startsWith("review-desk-ci-")),
    merge: (pr = "17") => invoke("merge-pr.ts", pr),
    diagnostic: () => invoke("local-ci.ts", "17"),
    recover: () => {
      writeFileSync(join(root, "recovering"), "")
      return invoke("local-ci-release.ts")
    },
  }
}
