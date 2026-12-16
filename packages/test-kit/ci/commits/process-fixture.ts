import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join, resolve } from "node:path"
import { Effect } from "effect"

export const scripts = resolve(import.meta.dirname, "../../../../.github/scripts/commits")

export function withProcessFixture(use: (root: string) => void): Effect.Effect<void> {
  return Effect.sync(() => {
    const root = mkdtempSync(join(tmpdir(), "review-desk-commits-"))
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
  const data = { root, state, calls, head, target, main, comparison, merged, workflow, scenario }
  writeFileSync(calls, "")
  writeFileSync(launcher, `
import { spawnSync } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
const { root, state, calls, head, target, main, comparison, merged, workflow, scenario } = ${JSON.stringify(data)}
const [command, ...args] = process.argv.slice(2)
const noInstall = ["no-install", "head-changed", "target-changed", "main-changed", "target-branch-changed",
  "status-failed", "evidence-failed", "merged-state", "merged-sha", "merge-race"].includes(scenario)
const emptyGroups = ["root-only", "commit-failed", "missing-tool", "interrupted"].includes(scenario)
const out = (value) => process.stdout.write(typeof value === "string" ? value : JSON.stringify(value))
const log = (entry) => appendFileSync(calls, entry + "\\n")
if (command !== "sudo") log(JSON.stringify([command, ...args]))
const is = (...prefix) => prefix.every((value, index) => args[index] === value)
if (command === "gh") {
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
    mkdirSync(join(argv.at(-1), "packages/test-kit"), { recursive: true })
  }
} else if (command === "uname") {
  out(scenario === "platform" ? "Darwin test arm64\\n" : "Linux test x86_64\\n")
} else if (command === "id") {
  out("31337\\n")
} else if (command === "sudo") {
  const [, , , , , , , cwd, ...operands] = args
  const split = operands.findIndex((value) => !value.includes("="))
  const env = Object.fromEntries(operands.slice(0, split).map((value) => [value.slice(0, value.indexOf("=")), value.slice(value.indexOf("=") + 1)]))
  const result = spawnSync(process.execPath, [process.argv[1], ...operands.slice(split)], { cwd, env, stdio: "inherit" })
  if (result.signal) process.kill(process.pid, result.signal)
  process.exit(result.status ?? 1)
} else {
  if (process.env.GH_TOKEN || process.env.REVIEW_DESK_CI_STATUS_TOKEN || process.env.GH_CONFIG_DIR ||
    process.env.CI !== "true" || !process.env.HOME?.endsWith("/worker/home")) {
    process.exit(79)
  }
  log("credential-free CI=true")
  if (command === "mkdir") mkdirSync(args.at(-1), { recursive: true })
  if (command === "rm") rmSync(args.at(-1), { recursive: true, force: true })
  if (command === "docker" && is("info")) out('["name=rootless"] 29.0.0\\n')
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
  if (command === "find" && scenario === "browser-failed") out("browser-results/raw/image-pair-example/trace.zip\\0")
  if (command === "base64") out("dHJhY2U=")
}
`)
  const bun = run("bun", ["--print", "process.execPath"], root).stdout.trim()
  for (const command of ["gh", "git", "uname", "id", "sudo"]) {
    writeFileSync(join(root, command), `#!/bin/sh\nexec "${bun}" "${launcher}" ${command} "$@"\n`, { mode: 0o755 })
  }
  function evidence(file: string): string {
    return readFileSync(join(state, readdirSync(state).find((name) => name.startsWith("run-")) ?? "", file), "utf8")
  }
  return {
    head, target, comparison, merged,
    calls: () => readFileSync(calls, "utf8"),
    report: () => evidence("report.json"),
    artifact: () => evidence("browser-1/image-pair/image-pair-example/trace.zip"),
    merge: (pr = "17") => run("bun", [join(scripts, "merge-pr.ts"), pr], root, {
      ...process.env, PATH: [root, process.env.PATH].join(delimiter),
      HOME: root, TMPDIR: root, GH_TOKEN: "fake-merge-token", GH_CONFIG_DIR: "/private/owner/gh",
      REVIEW_DESK_CI_USER: "local-ci-fixture", REVIEW_DESK_CI_STATUS_TOKEN: "fake-status-token",
    }),
  }
}
