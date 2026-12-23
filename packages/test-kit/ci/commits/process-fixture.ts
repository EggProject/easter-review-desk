import { ci } from "../../../../.github/scripts/config.ts"
import { commitlintRecording } from "./commitlint-recording.ts"
import { spawnSync } from "node:child_process"
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, dirname, join, resolve } from "node:path"
import { afterAll } from "@effect/vitest"
import { Effect } from "effect"

export const scripts = resolve(import.meta.dirname, "../../../../.github/scripts/commits")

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
      // Keep every real child process, but give all command names one executable file.
      const stub = join(folder, "launcher")
      writeFileSync(stub, `#!${bun()}\n${launcher}`, { mode: 0o755 })
      for (const command of ["gh", "git", "uname", "bun", "bunx", "node", "mkdir", "find", "docker", "preload.js"]) {
        const path = join(folder, command === "docker" ? "docker" : "tools", command)
        linkSync(stub, path)
      }
      commandFolder = folder
    } finally {
      if (commandFolder === undefined) rmSync(folder, { force: true, recursive: true })
    }
  }
  const tools = join(root, "tools")
  symlinkSync(join(commandFolder, "tools"), tools)
  return { tools, docker: join(commandFolder, "docker") }
}

afterAll(() => {
  if (commandFolder !== undefined) rmSync(commandFolder, { force: true, recursive: true })
  commandFolder = undefined
})

const launcher = `
import { createHash } from "node:crypto"
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { basename, delimiter, dirname, join, relative, sep } from "node:path"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"

const fixture = JSON.parse(readFileSync(join(dirname(process.env.PATH.split(delimiter)[0]), "fixture.json"), "utf8"))
const strings = value => value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.values(value).every(field => typeof field === "string")
if (!fixture || !["root", "tools", "state", "lock", "calls", "head", "target", "main", "comparison", "merged", "workflow",
    "scenario", "layout", "ownerGh"].every(key => typeof fixture[key] === "string") ||
    !strings(fixture.credentials) || !Array.isArray(fixture.views) || !fixture.views.every(strings)) {
  throw new Error("Invalid process fixture")
}
function execute(command, args, process) {
const { root, state, lock, calls, head, target, main, comparison, merged, workflow, scenario, layout, credentials, ownerGh, views } = fixture
const workflowPaths = ["_github/workflows/ci.yml", ".github/workflows/ci.yml"]
const present = workflowPaths.filter((path) => layout === "both" || path.startsWith(layout + "/"))
const scripts = ".github/scripts"
const selector = scripts + "/affected/select.ts"
const browserPlanner = scripts + "/affected/browser-plan.ts"
const checker = scripts + "/commits/check.mts"
const rootCheck = scripts + "/check/run.ts"
const noInstall = ["lock-interruption", "main-before-fetch", "bootstrap", "retargeted", "bad-title", "empty-title",
  "title-target-changed", "title-head-changed", "foreign", "late-log", "no-install", "head-changed", "target-changed", "main-changed", "target-branch-changed",
  "status-failed", "evidence-failed", "merged-state", "merged-sha", "merge-race", "docker-unavailable"].includes(scenario)
const emptyGroups = ["workflow-parallel", "test-kit", "omitted", "turbo-missing", "turbo-extra", "turbo-hit", "older", "hosted", "root-only", "commit-failed", "missing-tool", "interrupted"].includes(scenario)
const out = (value) => process.stdout.write(typeof value === "string" ? value : JSON.stringify(value))
const fail = (message) => { process.stderr.write(message); process.exit(1) }
const log = (entry) => appendFileSync(calls, entry + "\\n")
if (args.some((arg) => Object.values(credentials).some((value) => arg.includes(value)))) {
  fail("credential in command arguments")
}
log(JSON.stringify([command, ...args]))
const is = (...prefix) => prefix.every((value, index) => args[index] === value)
const [runFolder, workerFolder] = relative(root, process.cwd()).split(sep)
const validating = runFolder.startsWith("review-desk-ci-") && workerFolder === "worker"
const marker = (name) => join(root, name)
const seen = (name) => existsSync(marker(name))
const mark = (name) => writeFileSync(marker(name), "")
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
  log("credential-free " + command)
  log("job state " + state)
}
if (command === "gh") {
  const publishing = is("api", "--method", "POST")
  if (process.env.GH_TOKEN !== (publishing ? credentials.REVIEW_DESK_CI_STATUS_TOKEN : credentials.GH_TOKEN) ||
      process.env.GH_CONFIG_DIR !== ownerGh || readFileSync(join(ownerGh, "hosts.yml"), "utf8") !== "fake-authenticated-gh-session") {
    process.exit(78)
  }
  if (publishing) log("trusted publisher authenticated")
  if (is("api", "repos/EggProject/easter-review-desk/actions/workflows/ci.yml/runs?event=pull_request&head_sha=" + head + "&branch=feature")) {
    if (readFileSync(lock, "utf8") !== String(process.ppid)) fail("unexpected CI request")
    const repository = {full_name:"EggProject/easter-review-desk"}
    const run = {id:24, run_attempt:scenario === "actions-retry" && seen("jobs") ? 2 : 1,
      run_number:3, path:".github/workflows/ci.yml", event:"pull_request", head_sha:head, head_branch:"feature",
      repository, head_repository:repository, status:"completed", conclusion:"success",
      pull_requests:[{number:17,head:{ref:"feature",sha:head},base:{ref:"main"}}]}
    const changes = {
      "actions-head":{head_sha:merged}, "actions-branch":{head_branch:"another"}, "actions-pr":{pull_requests:[{...run.pull_requests[0],number:18}]},
      "actions-repo":{repository:{full_name:"other/repo"}}, "actions-fork":{head_repository:{full_name:"other/repo"}},
      "actions-event":{event:"workflow_dispatch"}, "actions-path":{path:".github/workflows/not-ci.yml"},
      "actions-failed":{conclusion:"failure"}, "actions-skipped":{conclusion:"skipped"}, "actions-pending":{status:"in_progress"},
      "actions-empty":{pull_requests:[]}, "actions-target":{pull_requests:[{...run.pull_requests[0],base:{ref:"other"}}]},
    }
    const workflow_runs = scenario === "actions-missing" ? [] : [{...run,...changes[scenario]}]
    if (scenario === "actions-failed" || scenario === "actions-pending") workflow_runs.unshift({...run,id:23,run_number:2})
    if (scenario === "actions") workflow_runs.push({...run,id:23,run_number:2,conclusion:"failure"})
    out({total_count:workflow_runs.length, workflow_runs})
  } else if (is("api", "repos/EggProject/easter-review-desk/actions/runs/24/jobs?filter=latest&per_page=100")) {
    mark("jobs")
    const install = !noInstall && scenario !== "actions-no-install"
    const groups = install && scenario !== "actions-no-browser" ? fixture.groups : 0
    const step = (name, skip) => ({name, status:"completed", conclusion:skip ? "skipped" : "success"})
    const job = (name, steps) => ({
      name, run_id:scenario === "actions-job-run" ? 23 : 24, head_sha:scenario === "actions-job-head" ? merged : head,
      status:"completed", conclusion:scenario === "actions-skip-" + name ? "skipped" : "success", steps,
    })
    const gates = [
      step("Check pull request commits", scenario === "actions-skip-step-gates"),
      step("Execute the planned tasks and verify the reports", !install || scenario === "actions-skip-execution"),
    ]
    const planMarker = "Verified plan (" + (scenario === "actions-inconsistent" ? false : install) + ", " +
      (scenario === "actions-overflow" ? fixture.maxHostedBrowserGroups + 1 : groups) + ")"
    const checks = install && scenario !== "actions-no-verify" ? 2 : 0
    if (install) gates.push(step("Verification groups (" + checks + ")", scenario === "actions-skip-groups"))
    if (scenario !== "actions-missing-marker") gates.push(step(planMarker, scenario === "actions-skip-marker"))
    if (scenario === "actions-duplicate-marker") gates.push(step(planMarker))
    const jobs = [
      job("plan", [step("Plan the affected work", scenario === "actions-skip-step-plan")]),
      job("gates", gates),
    ].filter(job => scenario !== "actions-missing-" + job.name)
    for (let id = 1; id <= checks; id++) {
      const number = scenario === "actions-duplicate-verify" ? 1 : id
      jobs.push(job("verify (" + number + ")", [step("Verify selected tasks and files", id === checks && scenario === "actions-skip-verify")]))
    }
    if (scenario === "actions-missing-verify") jobs.pop()
    for (let id = 1; id <= groups; id++) {
      jobs.push(job("browser (" + (scenario === "actions-offset-browser" ? id + 1 : id) + ")", [
        step("Run selected suites in pinned headed Chrome", id === groups && scenario === "actions-skip-browser-run"),
        step("Verify the Playwright report against the selected suites", id === groups && scenario === "actions-skip-browser-report"),
      ]))
    }
    if (scenario === "actions-missing-browser") jobs.pop()
    if (scenario === "actions-extra-browser") jobs.push(job("browser (" + (groups + 1) + ")", jobs.at(-1).steps))
    for (const [name, selected, limit] of [["verify", checks, fixture.maxHostedVerificationGroups], ["browser", groups, fixture.maxHostedBrowserGroups]]) {
      for (let id = selected + 1; id <= limit; id++) {
        jobs.push({...job(name + " (" + id + ")", []), conclusion:scenario === "actions-run-unselected" ? "success" : "skipped"})
      }
    }
    if (scenario !== "actions-missing-complete") jobs.push(job("CI complete", [
      step("Require every planned job", scenario === "actions-skip-matrix"),
    ]))
    out({total_count:jobs.length,jobs})
  } else if (is("pr", "view") && args.includes("state,mergeCommit")) {
    out({ state: scenario === "merged-state" ? "OPEN" : "MERGED", mergeCommit: { oid: scenario === "merged-sha" ? "bad" : merged } })
  } else if (is("pr", "view", "17", "--repo", "EggProject/easter-review-desk", "--json", "title,headRefOid,headRefName,baseRefName,baseRefOid,mergeable")) {
    const subject = "fix(ci): preserve the user's resolution (#427)"
    out({ title: scenario === "bad-title" ? "missing type" : scenario === "empty-title" ? "" : subject,
      baseRefName: scenario === "retargeted" ? "other" : "main",
      headRefName: scenario === "title-branch-changed" ? "replacement" : "feature",
      mergeable: scenario === "title-conflict" ? "CONFLICTING" : "MERGEABLE",
      headRefOid: scenario === "title-head-changed" ? merged : head,
      baseRefOid: scenario === "main-during-poll" ? main : ["title-target-changed", "title-conflict", "target-changed", "bootstrap-title"].includes(scenario) ? merged : target })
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
      headRefName: "feature",
      headRefOid: scenario === "invalid-sha" ? "bad" : current && scenario === "head-changed" ? merged : head,
      ...views[read - 1] })
  } else if (is("pr", "merge") && scenario === "merge-race") {
    process.stderr.write("head SHA did not match")
    process.exit(1)
  } else if (is("api", "--method", "POST")) {
    const description = args.find((item) => item.startsWith("description=")).slice(12)
    const result = args.find((item) => item.startsWith("state=")).slice(6)
    if (result === "pending" && readFileSync(lock, "utf8") !== String(process.ppid)) {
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
  if (action === "remote") out("https://github.com/EggProject/easter-review-desk.git\\n")
  if (action === "rev-parse" && argv.length === 4) out([head, main, "9".repeat(40)].join("\\n") + "\\n")
  else if (action === "rev-parse" && ref === "HEAD" && ["main-before-fetch", "main-during-poll"].includes(scenario)) out(target + "\\n")
  else if (action === "rev-parse") out((ref === "refs/heads/candidate" ||
    (ref === "HEAD" && (args[0] !== "-c" || scenario.startsWith("bootstrap") || ["expired", "wrong-approval"].includes(scenario))) ? head : main) + "\\n")
  if (action === "merge-base") out(comparison + "\\n")
  if (action === "status" && argv.includes("--branch")) out(scenario === "dirty-copy" && seen("cloned") ? "## HEAD (no branch)\\n?? stray\\n" : "## HEAD (no branch)\\n")
  if (action === "ls-tree" || action === "show") {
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
        ? workflow.replaceAll(".github/scripts/", "_github/scripts/") : workflow
      out(scenario === "workflow-command" ? contents.replace("check/hosted.ts", "check/other.ts")
        : scenario === "workflow-condition" ? contents.replace("needs.plan.outputs.install == 'true'", "needs.plan.outputs.install == 'false'")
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
    const bootstrapDrift = scenario === "bootstrap-main" && seen("jobs")
    out((bootstrapDrift || (complete && scenario === "main-changed") ? merged : main) + "\\trefs/heads/main\\n")
  }
  if (action === "init") mkdirSync(destination ?? ref)
  if (action === "bundle") writeFileSync(destination, "")
  if (action === "clone") {
    if (!validating || !relative(root, argv.at(-2)).startsWith(runFolder + sep) || !argv.at(-2).endsWith(".bundle")) process.exit(79)
    // Check the validated environment again across two real process boundaries.
    const absent = [...Object.keys(credentials), "GIT_CONFIG_COUNT", "DOCKER_HOST"]
    const present = ["HOME", "CI", "XDG_CONFIG_HOME", "TMPDIR", "BUN_INSTALL_CACHE_DIR", "TURBO_CACHE_DIR",
      "GH_CONFIG_DIR", "DOCKER_CONFIG", "GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_GLOBAL"]
    const checks = [
      ...absent.map(key => '[ -z "$' + '{' + key + '+x}" ]'),
      ...present.map(key => '[ "$' + key + '" = "$1" ] && shift'),
    ]
    const probe = require("node:child_process").spawnSync("/bin/sh",
      ["-c", '/bin/sh -c "$1" check "$@"; exit $?', "validation", "shift && " + checks.join(" && "),
        ...present.map(key => process.env[key])], { env: process.env })
    if (probe.status !== 0) process.exit(79)
    log("credential-free descendant")
    mkdirSync(join(argv.at(-1), "packages/test-kit"), { recursive: true })
    writeFileSync(join(argv.at(-1), "package.json"), JSON.stringify({ workspaces: ["packages/test-kit"] }))
    writeFileSync(join(argv.at(-1), "bun.lock"), "lock")
    mkdirSync(join(argv.at(-1), "scripts/browser"), { recursive: true })
    writeFileSync(join(argv.at(-1), "scripts/browser/index.ts"), "image input")
    writeFileSync(join(argv.at(-1), "scripts/browser/docker-resources.ts"), "image input")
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
  const temporary = /^review-desk-test:[a-f0-9-]{36}$/.test(args.at(-1))
  const cleanup = temporary && (is("image", "ls", "--quiet", "--filter", "label=" + args.at(-1).replace(":", "=")) ||
    is("image", "rm", "--no-prune"))
  if (command === "docker" && !cleanup && !is("info") && !is("image", "inspect") &&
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
  function report(folder, file) {
    const config = readFileSync(join(process.env.REVIEW_DESK_TEST_CONFIGS, folder.split("/")[1] + ".mjs"), "utf8")
    const output = config.split('"json":"')[1].split('"')[0]
    writeFileSync(output, JSON.stringify({ success: true, testResults: [
      { name: join(process.cwd(), folder, file), status: "passed", assertionResults: [{ status: "passed" }] },
    ] }))
  }
  if (command === "bun" && is("run", rootCheck)) report("packages/test-kit", "ci/affected/check.test.ts")
  if (command === "bunx" && is("turbo", "run")) {
    const ids = args.slice(2).filter((arg) => !arg.startsWith("--"))
    const node = (taskId) => ({ taskId, hash: createHash("sha256").update(taskId).digest("hex").slice(0, 16),
      directory: taskId.includes("test-kit") ? "packages/test-kit" : "apps/" + taskId.split("/")[1].split("#")[0],
      outputs: taskId.endsWith("#build") ? ["dist/**"] : [],
      dependencies: taskId === "@easter-review-desk/test-kit#browser:ci-browser-smoke" ? ["@scope/web#build"] : [] })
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
      if (ids.includes("@scope/web#test")) report("apps/web", "src/page.test.ts")
      if (ids.includes("@easter-review-desk/test-kit#test")) report("packages/test-kit", "ci/browser/workflow.test.ts")
      mkdirSync(".turbo/runs", { recursive: true })
      writeFileSync(join(".turbo/runs", Date.now() + "-" + Math.random() + ".json"), JSON.stringify({ turboVersion: "2.11.10",
        tasks: executed.map((taskId) => ({ ...node(taskId), execution: { exitCode: 0 },
          cache: { status: scenario === "turbo-hit" ? "HIT" : "MISS" } })) }))
    }
  }
  const imageId = "sha256:" + "7".repeat(64)
  if (command === "bun" && is("-e")) out(imageId)
  if (command === "docker" && is("image", "ls")) out(imageId)
  if (command === "docker" && is("image", "inspect")) out(imageId + (process.arch === "arm64" ? " linux/arm64" : " linux/amd64"))
  if (command === "docker" && is("info")) out("linux\\n")
  if (command === "bun" && is("--version")) out("1.4.5\\n")
  if (command === "node" && is("--version")) out("v26.13.1\\n")
  if (command === "node" && !is("--version") && ["commit-failed", "older", "hosted"].includes(scenario)) process.exit(1)
  if (command === "node" && !is("--version") && scenario === "missing-tool") process.exit(127)
  if (command === "node" && !is("--version") && scenario === "interrupted") process.kill(process.pid, "SIGTERM")
  if (command === "bun" && is("run", selector, "--plan")) {
    out(scenario === "bad-plan" ? "install maybe\\n" : noInstall ? "install false\\n" : "install true\\ncheck " + fixture.affected + "\\n")
  } else if (command === "bun" && is("run", selector)) {
    const kit = scenario === "test-kit"
    const files = kit ? [{ owner: "@easter-review-desk/test-kit#test", file: "packages/test-kit/ci/browser/workflow.test.ts" }]
      : [{ owner: fixture.affected, file: "packages/test-kit/ci/affected/check.test.ts" }]
    if (!kit && scenario !== "root-only") files.push({ owner: "@scope/web#test", file: "apps/web/src/page.test.ts" })
    out("selection " + JSON.stringify({ base: comparison, head, files: files.map(file => ({ ...file, reasons: ["test"] })) }) + "\\n")
    out(scenario === "test-kit" ? "task @easter-review-desk/test-kit#test\\n\\n" : scenario === "root-only" ? "check " + fixture.affected + "\\n"
      : scenario === "omitted" ? "task @scope/web#lint\\ntask @scope/web#test\\ntask @scope/web#typecheck\\ncheck " + fixture.affected + "\\n"
      : ["turbo-missing", "turbo-extra", "turbo-hit", "exact"].includes(scenario) ? "task @scope/server#build\\ntask @scope/web#build\\ntask @scope/web#test\\ncheck " + fixture.affected + "\\n"
      : "task @scope/web#test\\ncheck " + fixture.affected + "\\n")
  }
  if (command === "bun" && is("run", browserPlanner)) {
    const suites = scenario === "ordinary-audit" ? ["ci-browser-smoke"]
      : ["ci-browser-smoke", "html-anchor", "image-pair", "inbox", "video-marks"]
    const count = Math.min(fixture.groups, suites.length)
    const include = Array.from({ length: count }, (_, index) => ({
      id: index + 1,
      suites: suites.filter((_, n) => n % count === index).join(" "),
      prerequisites: index === 0 ? "@scope/web#build" : "",
    }))
    out(scenario === "invalid-matrix" ? { include: [{ id: 1, suites: "" }] }
      : { include: emptyGroups ? [] : include })
  }
  if (command === "bun" && is("run", "browser")) {
    if (args[2] === "ci-browser-smoke" && readFileSync("apps/web/dist/index.js", "utf8") !== "@scope/web#build") {
      fail("missing verified smoke prerequisite")
    }
    const names = [args[2], ...args.slice(3).filter(arg => arg.startsWith("browser/")).map(arg => arg.split("/")[1])]
    const rootDir = "/repo/packages/test-kit/browser"
    const specs = names.map(id => ({ id, file: id + "/cart.SPEC.ts", ok: true, title: "cart",
      tests: [{ status: "expected", expectedStatus: "passed", results: [{ status: "passed", retry: 0, errors: [] }] }] }))
    if (!args.includes("--grep-invert")) specs.push({ ...specs[0], id: "headed", file: "ci-browser-smoke/extension.SPEC.ts",
      title: "the headed MV3 worker captures the reference colours and returns the request ID" })
    const report = {
      config: { rootDir, projects: [{ testDir: rootDir, repeatEach: 1, retries: 0 }] },
      stats: { startTime: new Date().toISOString(), expected: specs.length, unexpected: 0, skipped: 0, flaky: 0 }, errors: [], suites: [{ specs }]
    }
    report.config.workers = Number(args.find(arg => arg.startsWith("--workers="))?.split("=")[1])
    writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE.slice(6), JSON.stringify(report))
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
}

// Keep real children for signals, the credential probe,
// and Docker availability. Replay ordinary CLI responses locally.
if (import.meta.main) {
  await execute(basename(process.argv[1]), process.argv.slice(2), process)
} else {
  // A static import here would bind Bun's named exports before the preload
  // installs the fakes, making the controller spawn every command again.
  if (fixture.scenario === "main-during-poll") {
    const timers = require("node:timers/promises")
    timers.setTimeout = async (ms, value, options) => {
      options?.signal?.throwIfAborted()
      appendFileSync(fixture.calls, JSON.stringify(["merge delay", ms]) + "\\n")
      return value
    }
  }
  const cp = require("node:child_process")
  const { spawn, spawnSync } = cp
  function capture(command, args, { cwd, env }) {
    const result = { status: 0, stdout: "", stderr: "", signal: null }
    // Execute synchronously so parallel jobs never yield with another job's cwd.
    const previous = process.cwd()
    try {
      if (cwd) process.chdir(cwd)
      execute(command, args, {
        env, ppid: process.pid, cwd: process.cwd, platform: process.platform, arch: process.arch,
        stdout: { write: text => { result.stdout += text } },
        stderr: { write: text => { result.stderr += text } },
        exit(status) { result.status = status; throw result },
      })
    } catch (error) {
      if (error !== result) throw error
    } finally {
      if (cwd) process.chdir(previous)
    }
    return result
  }
  const lint = new Map(${JSON.stringify([...commitlintRecording])})
  cp.spawnSync = (command, args, options) => {
    if (command === process.execPath && args[0]?.endsWith("/@commitlint/cli/cli.js")) {
      const expected = [join(options.cwd, "packages/test-kit/node_modules/@commitlint/cli/cli.js"),
        "--config", join(options.cwd, "commitlint.config.mjs"), "--no-color", "--strict"]
      const status = lint.get(options.input.replace(/\\n$/, ""))
      if (JSON.stringify(args) !== JSON.stringify(expected) || status === undefined) throw new Error("Unrecorded squash message or lint arguments")
      return { status, signal: null }
    }
    return command === "gh" ? capture(command, args, options) : spawnSync(command, args, options)
  }
  cp.spawn = (command, args, options) => {
    if (command === "docker" && fixture.scenario === "docker-unavailable" ||
        command === "node" && args[0] !== "--version" ||
        !["git", "gh", "bun", "bunx", "uname", "mkdir", "find", "docker", "node"].includes(command)) {
      return spawn(command, args, options)
    }
    const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough() })
    queueMicrotask(() => {
      try {
        options.signal?.throwIfAborted()
        const result = capture(command, args, options)
        child.stdout.end(result.stdout)
        child.stderr.end(result.stderr)
        child.emit("close", result.status, null)
      } catch (error) {
        child.emit("error", error)
        child.emit("close", null, null)
      }
    })
    return child
  }
}
`

interface PullRequestView {
  readonly headRefOid?: string
  readonly baseRefOid?: string
  readonly headRefName?: string
}

export function localCiFixture(root: string, scenario = "", layout: CandidateLayout = ".github",
  views: readonly PullRequestView[] = []) {
  const policy = scenario === "nested-state"
    ? { ...ci.controller, state: "private", lock: "locks/owner", guard: "storage/guard.sqlite" }
    : ci.controller
  const head = "a".repeat(40)
  const main = scenario.startsWith("bootstrap") || scenario === "wrong-approval"
    ? policy.bootstrap : "c".repeat(40)
  const target = scenario.startsWith("bootstrap") || scenario === "wrong-approval" ? main : "b".repeat(40)
  const comparison = "d".repeat(40)
  const merged = "e".repeat(40)
  const state = join(root, policy.state)
  const lock = join(state, policy.lock)
  const calls = join(root, "calls")
  const { tools, docker } = commands(root, launcher)
  const workflow = readFileSync(new URL("../../../../.github/workflows/ci.yml", import.meta.url), "utf8")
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
  const sourceRoot = resolve(scripts, "../../..")
  const ownerDocker = join(root, ".docker")
  mkdirSync(ownerGh)
  mkdirSync(join(ownerDocker, "run"), { recursive: true })
  writeFileSync(join(ownerDocker, "run/docker.sock"), "")
  if (scenario.startsWith("bootstrap") || ["expired", "wrong-approval"].includes(scenario)) {
    const approval = join(state, policy.approval)
    mkdirSync(dirname(approval), { recursive: true, mode: 0o700 })
    writeFileSync(approval, `17 ${scenario === "wrong-approval" ? merged : head}`)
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
  const affected = scenario === "nested-state" ? "planner-files" : ci.checks.affected
  const groups = scenario === "nested-state" ? 2 : ci.planner.maxBrowserGroups
  const data = { affected, groups, maxHostedBrowserGroups: ci.planner.maxHostedBrowserGroups, maxHostedVerificationGroups: ci.planner.maxHostedVerificationGroups, root, tools, state, lock, calls, head, target, main, comparison, merged, workflow, scenario, layout, credentials, ownerGh, views }
  writeFileSync(calls, "")
  writeFileSync(join(root, "fixture.json"), JSON.stringify(data))
  function evidence(file: string): string {
    return readFileSync(join(state, readdirSync(state).find((name) => name.startsWith("run-") && name !== "run-previous") ?? "", file), "utf8")
  }
  let controller = scripts
  if (["omitted", "lock-interruption", "nested-state"].includes(scenario)) {
    controller = join(root, "controller/.github/scripts/commits")
    mkdirSync(controller, { recursive: true })
    symlinkSync(resolve(scripts, "../../../node_modules"), join(root, "controller/node_modules"))
    const tools = "packages/test-kit/node_modules"
    mkdirSync(join(root, "controller", tools), { recursive: true })
    for (const path of ["commitlint.config.mjs", `${tools}/@commitlint`]) {
      symlinkSync(join(sourceRoot, path), join(root, "controller", path))
    }
    for (const file of ["../config.ts", "../config.json", "../../workflows"]) {
      if (scenario === "nested-state" && file === "../config.json") {
        writeFileSync(resolve(controller, file), JSON.stringify({
          ...ci, controller: policy, checks: { ...ci.checks, affected },
          planner: { ...ci.planner, maxBrowserGroups: groups },
        }))
      } else if (scenario === "nested-state" && file === "../config.ts") {
        writeFileSync(resolve(controller, file), readFileSync(resolve(scripts, file)))
      } else symlinkSync(resolve(scripts, file), resolve(controller, file))
    }
    symlinkSync(join(sourceRoot, "packages/test-kit/package.json"), join(root, "controller/packages/test-kit/package.json"))
    if (scenario === "nested-state") {
      mkdirSync(join(controller, "../affected"))
      for (const file of ["root-checks.ts", "vitest-plan.ts"]) {
        writeFileSync(join(controller, "../affected", file), readFileSync(join(scripts, "../affected", file)))
      }
    } else symlinkSync(resolve(scripts, "../affected"), join(controller, "../affected"))
    for (const file of readdirSync(scripts).filter((name) => name.startsWith("local-ci") || name === "hosted-ci.ts" || name === "merge-pr.ts")) {
      const source = readFileSync(join(scripts, file), "utf8")
      writeFileSync(join(controller, file), file === "local-ci-workflow.ts" && scenario === "omitted"
        ? source.replace('const turboGates = ["test", "typecheck", "lint"]', 'const turboGates = ["test", "lint"]') : source)
    }
  }
  const invoke = (file: string, ...args: string[]) => {
    const executable = bun()
    const entry = scenario === "lock-interruption" ? scripts : controller
    return run(executable, ["--preload", join(tools, "preload.js"), join(entry, file), ...args], root, {
      ...process.env, ...credentials, GIT_CONFIG_COUNT: "1",
      PATH: scenario === "docker-unavailable" ? tools : [tools, docker].join(delimiter), HOME: root, TMPDIR: root,
      GH_CONFIG_DIR: ownerGh, DOCKER_CONFIG: ownerDocker,
    })
  }
  return {
    lock, head, target, main, comparison, merged, credentials,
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
    locked: () => existsSync(lock),
    holdLock: (pid = process.pid) => {
      mkdirSync(lock, { recursive: true, mode: 0o700 })
      writeFileSync(join(lock, String(pid)), String(pid))
    },
    artifact: (name: string) => evidence(`browser-1/ci-browser-smoke/ci-browser-smoke-example/${name}`),
    workspaces: () => readdirSync(root).filter((name) => name.startsWith("review-desk-ci-")),
    merge: (pr = "17") => invoke("merge-pr.ts", pr),
    diagnostic: () => invoke("local-ci.ts", "17"),
  }
}
