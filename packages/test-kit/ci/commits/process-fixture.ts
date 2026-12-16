import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { Effect } from "effect"

export const scripts = resolve(import.meta.dirname, "../../../../.github/scripts/commits")

export function withProcessFixture(use: (root: string) => void): Effect.Effect<void> {
  return Effect.sync(() => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "review-desk-commits-")))
    try {
      use(root)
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

export function localCiFixture(root: string, scenario = "") {
  const head = "a".repeat(40)
  const target = "b".repeat(40)
  const main = "c".repeat(40)
  const comparison = "d".repeat(40)
  const merged = "e".repeat(40)
  const state = join(root, ".local/state/review-desk/local-ci")
  const calls = join(root, "calls")
  const workflow = readFileSync(new URL("../../../../.github/workflows/ci.yml", import.meta.url), "utf8")
  const launcher = join(root, "mock.mjs")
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
  const ownerDocker = join(root, ".docker")
  mkdirSync(ownerGh)
  mkdirSync(ownerDocker)
  writeFileSync(join(ownerGh, "hosts.yml"), "fake-authenticated-gh-session")
  writeFileSync(join(ownerDocker, "config.json"), '{"credsStore":"fake-owner-helper"}')
  const data = { root, state, calls, head, target, main, comparison, merged, workflow, scenario, credentials, ownerGh }
  writeFileSync(calls, "")
  writeFileSync(launcher, `
import { spawnSync } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, relative, sep } from "node:path"
const { root, state, calls, head, target, main, comparison, merged, workflow, scenario, credentials, ownerGh } = ${JSON.stringify(data)}
const [command, ...args] = process.argv.slice(2)
const noInstall = ["no-install", "head-changed", "target-changed", "main-changed", "target-branch-changed",
  "status-failed", "evidence-failed", "merged-state", "merged-sha", "merge-race", "docker-unavailable"].includes(scenario)
const emptyGroups = ["root-only", "commit-failed", "missing-tool", "interrupted"].includes(scenario)
const out = (value) => process.stdout.write(typeof value === "string" ? value : JSON.stringify(value))
const log = (entry) => appendFileSync(calls, entry + "\\n")
log(JSON.stringify([command, ...args]))
const is = (...prefix) => prefix.every((value, index) => args[index] === value)
const [runFolder, workerFolder] = relative(root, process.cwd()).split(sep)
const validating = runFolder.startsWith("review-desk-ci-") && workerFolder === "worker"
if (validating || !["gh", "git", "uname"].includes(command)) {
  const worker = join(root, runFolder, "worker")
  const env = process.env
  const dockerConfig = join(worker, "docker")
  const ghConfig = join(worker, "gh")
  if (!validating || (statSync(join(root, runFolder)).mode & 0o077) !== 0 ||
    Object.keys(credentials).some((name) => env[name] !== undefined) || env.GIT_CONFIG_COUNT !== undefined ||
    env.CI !== "true" || env.HOME !== join(worker, "home") ||
    env.XDG_CONFIG_HOME !== join(worker, "home/.config") || env.TMPDIR !== join(worker, "tmp") ||
    env.GH_CONFIG_DIR !== ghConfig || existsSync(join(ghConfig, "hosts.yml")) ||
    env.DOCKER_CONFIG !== dockerConfig || env.GIT_CONFIG_NOSYSTEM !== "1" || env.GIT_CONFIG_GLOBAL !== "/dev/null" ||
    readFileSync(join(dockerConfig, "config.json"), "utf8").includes("fake-owner-helper")) {
    process.stderr.write("validation process inherited credentials or used a non-disposable configuration")
    process.exit(79)
  }
  log(command === "probe" ? "credential-free descendant" : "credential-free " + command)
}
if (command === "gh") {
  const publishing = is("api")
  if (process.env.GH_TOKEN !== (publishing ? credentials.REVIEW_DESK_CI_STATUS_TOKEN : credentials.GH_TOKEN) ||
      process.env.GH_CONFIG_DIR !== ownerGh || readFileSync(join(ownerGh, "hosts.yml"), "utf8") !== "fake-authenticated-gh-session") {
    process.exit(78)
  }
  if (publishing) log("trusted publisher authenticated")
  if (is("pr", "view") && args.includes("state,mergeCommit")) {
    out({ state: scenario === "merged-state" ? "OPEN" : "MERGED", mergeCommit: { oid: scenario === "merged-sha" ? "bad" : merged } })
  } else if (is("pr", "view")) {
    const current = (existsSync(state) ? readdirSync(state, { recursive: true }) : []).some((name) => String(name).endsWith("report.json"))
    out({ state: scenario === "closed" ? "CLOSED" : "OPEN", mergeable: scenario === "conflict" ? "CONFLICTING" : "MERGEABLE",
      isDraft: scenario === "draft", isCrossRepository: scenario === "fork",
      baseRefName: current && scenario === "target-branch-changed" ? "other" : "main",
      baseRefOid: current && scenario === "target-changed" ? merged : target,
      headRefName: scenario === "version" ? "release-please--branches--main" : "feature",
      headRefOid: scenario === "invalid-sha" ? "bad" : current && scenario === "head-changed" ? merged : head })
  } else if (is("pr", "merge") && scenario === "merge-race") {
    process.stderr.write("head SHA did not match")
    process.exit(1)
  } else if (is("api", "--method", "POST")) {
    const description = args.find((item) => item.startsWith("description=")).slice(12)
    const result = args.find((item) => item.startsWith("state=")).slice(6)
    if (result === "success" && scenario === "status-failed") process.exit(1)
    if (result === "pending" && scenario === "evidence-failed") {
      const folder = readdirSync(state).find((name) => name.startsWith("run-"))
      mkdirSync(join(state, folder, "report.json"))
    }
    out({ state: result, context: "local-ci", id: 1, description })
  } else if (is("api")) {
    out([{ context: "local-ci", state: "success", id: 2, description: "older manual status" }])
  }
} else if (command === "git") {
  const argv = args[0] === "-c" ? args.slice(2) : args
  const [action, ref, destination] = argv
  if (action === "remote") out("https://github.com/EggProject/easter-review-desk-mcp.git\\n")
  if (action === "rev-parse") out((ref === "refs/heads/candidate" || (ref === "HEAD" && args[0] !== "-c") ? head : main) + "\\n")
  if (action === "merge-base") out(comparison + "\\n")
  if (action === "show") out(scenario === "workflow-command" ? workflow.replace("bunx turbo run build", "bunx turbo run lint")
    : scenario === "workflow-condition" ? workflow.replace("steps.select.outputs.tasks != ''", "steps.select.outputs.tasks == ''")
    : scenario === "workflow-browser" ? workflow.replace("retain-on-failure", "off") : workflow)
  if (action === "ls-remote") {
    const complete = (existsSync(state) ? readdirSync(state, { recursive: true }) : []).some((name) => String(name).endsWith("report.json"))
    out((complete && scenario === "main-changed" ? merged : main) + "\\trefs/heads/main\\n")
  }
  if (action === "init") mkdirSync(destination)
  if (action === "bundle") writeFileSync(destination, "")
  if (action === "clone") {
    if (!validating || !relative(root, argv.at(-2)).startsWith(runFolder + sep) || !argv.at(-2).endsWith(".bundle")) process.exit(79)
    const probe = spawnSync(process.execPath, [process.argv[1], "probe"], { stdio: "inherit" })
    if (probe.status !== 0) process.exit(79)
    mkdirSync(join(argv.at(-1), "packages/test-kit"), { recursive: true })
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
  if (command === "mkdir") mkdirSync(args.at(-1), { recursive: true })
  if (command === "docker" && is("info")) out("linux\\n")
  if (command === "bun" && is("--version")) out("1.4.5\\n")
  if (command === "node" && is("--version")) out("v26.13.1\\n")
  if (command === "node" && !is("--version") && scenario === "commit-failed") process.exit(1)
  if (command === "node" && !is("--version") && scenario === "missing-tool") process.exit(127)
  if (command === "node" && !is("--version") && scenario === "interrupted") process.kill(process.pid, "SIGTERM")
  if (command === "bun" && is("run", ".github/scripts/affected/select.ts", "--plan")) {
    out(scenario === "bad-plan" ? "install maybe\\n" : noInstall ? "install false\\n" : "install true\\ncheck ci-affected\\n")
  } else if (command === "bun" && is("run", ".github/scripts/affected/select.ts")) {
    out(scenario === "root-only" ? "check ci-affected\\n" : "task @scope/web#test\\ncheck ci-affected\\n")
  }
  if (command === "bun" && is("run", ".github/scripts/affected/browser-plan.ts")) {
    out(scenario === "invalid-matrix" ? { include: [{ id: 1, suites: "" }] }
      : emptyGroups ? { include: [] } : { include: [
        { id: 1, suites: "ci-browser-smoke image-pair", prerequisites: "@scope/web#build" },
        { id: 2, suites: "video-marks", prerequisites: "" },
      ] })
  }
  if (command === "bun" && is("run", "browser", "ci-browser-smoke") && args.includes("--grep-invert") &&
    scenario === "browser-failed") process.exit(1)
  if (command === "find" && scenario === "browser-failed") {
    const path = "browser-results/raw/image-pair-example/trace.zip"
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, "trace")
    out(path + "\\0")
  }
}
`)
  const bun = run("bun", ["--print", "process.execPath"], root).stdout.trim()
  for (const command of ["gh", "git", "uname", "bun", "bunx", "node", "mkdir", "find",
    ...(scenario === "docker-unavailable" ? [] : ["docker"])]) {
    writeFileSync(join(root, command), `#!/bin/sh\nexec "${bun}" "${launcher}" ${command} "$@"\n`, { mode: 0o755 })
  }
  function evidence(file: string): string {
    return readFileSync(join(state, readdirSync(state).find((name) => name.startsWith("run-")) ?? "", file), "utf8")
  }
  return {
    head, target, comparison, merged, credentials,
    calls: () => readFileSync(calls, "utf8"),
    report: () => evidence("report.json"),
    log: () => evidence("run.log"),
    artifact: () => evidence("browser-1/image-pair/image-pair-example/trace.zip"),
    workspaces: () => readdirSync(root).filter((name) => name.startsWith("review-desk-ci-")),
    merge: (pr = "17") => run(bun, [join(scripts, "merge-pr.ts"), pr], root, {
      ...process.env, ...credentials, GIT_CONFIG_COUNT: "1", PATH: root, HOME: root, TMPDIR: root,
      GH_CONFIG_DIR: ownerGh, DOCKER_CONFIG: ownerDocker,
    }),
  }
}
