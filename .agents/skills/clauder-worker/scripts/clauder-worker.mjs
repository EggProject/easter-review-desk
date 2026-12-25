#!/usr/bin/env node
// Starts one worker session through `clauder -p` in a linked Git worktree and waits for its result.
import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  createWriteStream, linkSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

const CONFIG_FILE = ".agents/config/clauder-worker.json"
const FOLDERS_FILE = ".agents/config/folders.json"
const SETTINGS_FILE = ".claude/settings.local.json"
const RULES_FILE = join(dirname(fileURLToPath(import.meta.url)), "../references/worker-rules.md")
const HELP = `Usage: clauder-worker.mjs --name <name> --branch <branch> --brief <file> --report-to <session> [options]

Starts a worker in the worktree of the branch and waits for its result. Creates the worktree when it is missing.

  --name <name>          Session name; the script appends the model to it
  --branch <branch>      Branch of the worktree
  --brief <file>         Text of the task
  --report-to <session>  Name of the session that starts the worker (the first line of ListAgents)
  --base <ref>           Start of a new branch (default: "base" of ${CONFIG_FILE})
  --exclude <model>      Do not use this model, for example the author of reviewed code; repeatable
  --help                 Show this help

Exit codes: 0 the worker finished, 1 the run failed, 2 wrong usage or configuration`

class UsageError extends Error {}

function run(command, args, cwd, stdio = "pipe") {
  const out = spawnSync(command, args, { cwd, encoding: "utf8", stdio })
  if (out.error) throw out.error
  if (out.status !== 0) throw new Error(`${command} ${args.join(" ")} failed: ${(out.stderr ?? "").trim()}`)
  return (out.stdout ?? "").trim()
}

const git = (cwd, ...args) => run("git", ["-C", cwd, ...args])

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"))
  } catch (cause) {
    throw new UsageError(`cannot read ${path}: ${cause.message}`)
  }
}

function readOptions(argv) {
  let values
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        name: { type: "string" }, branch: { type: "string" }, brief: { type: "string" },
        "report-to": { type: "string" }, base: { type: "string" },
        exclude: { type: "string", multiple: true, default: [] }, help: { type: "boolean" },
      },
    }))
  } catch (cause) {
    throw new UsageError(cause.message)
  }
  if (values.help) return values
  for (const key of ["name", "branch", "brief", "report-to"]) {
    if (!values[key]?.trim()) throw new UsageError(`--${key} is required`)
  }
  if (!/^[A-Za-z0-9_-]+$/.test(values.name)) throw new UsageError("--name may contain letters, digits, _ and -")
  return values
}

function readConfig(root) {
  const config = readJson(join(root, CONFIG_FILE))
  const lists = ["models", "prepare", "allowedTools", "disallowedTools", "requiredTools", "removedEnvironment"]
  for (const key of lists) if (!Array.isArray(config[key])) throw new UsageError(`${CONFIG_FILE}: "${key}" must be a list`)
  if (!config.models.length || config.models.some(entry => !entry?.model || !entry.effort)) {
    throw new UsageError(`${CONFIG_FILE}: every entry of "models" needs "model" and "effort"`)
  }
  if (!config.requiredTools.length) throw new UsageError(`${CONFIG_FILE}: "requiredTools" must name a web search tool`)
  if (config.settings?.sandbox?.enabled !== true || config.settings.sandbox.allowUnsandboxedCommands !== false) {
    throw new UsageError(`${CONFIG_FILE}: the sandbox must be enabled, without unsandboxed commands`)
  }
  if (!config.settings.sandbox.filesystem?.denyRead?.includes("~/")) {
    throw new UsageError(`${CONFIG_FILE}: the sandbox must deny reading "~/"`)
  }
  return config
}

// The branch may already have a worktree. The main checkout never counts as one.
function openWorktree(main, branch, base, config) {
  const records = git(main, "worktree", "list", "--porcelain").split("\n\n").map(record => record.split("\n"))
  const existing = records.find(lines => lines.includes(`branch refs/heads/${branch}`))
  if (existing) {
    const path = existing[0].slice("worktree ".length)
    if (realpathSync(path) === realpathSync(main)) throw new UsageError(`${branch} is checked out in the main checkout`)
    return path
  }
  const folders = readJson(join(main, FOLDERS_FILE))
  const pattern = folders.paths?.["work worktree"]
  if (!pattern || !folders["worktree-folder"]) throw new UsageError(`${FOLDERS_FILE}: the "work worktree" path is missing`)
  const path = resolve(main, pattern.replace("<worktree-folder>", folders["worktree-folder"]).replace("<branch>", branch))
  const known = spawnSync("git", ["-C", main, "show-ref", "--verify", "--quiet", `refs/heads/${branch}`]).status === 0
  git(main, "worktree", "add", ...(known ? [path, branch] : ["--no-track", "-b", branch, path, base]))
  for (const [command, ...args] of config.prepare) run(command, args, path, ["ignore", "ignore", "pipe"])
  return path
}

// The worker reads and writes only its worktree. A commit also needs the shared Git folder.
function limitToWorktree(settings, worktree, common) {
  const { filesystem } = settings.sandbox
  const allowRead = [...filesystem.allowRead ?? [], worktree, common]
  return { ...settings, sandbox: { ...settings.sandbox, filesystem: { ...filesystem, allowRead } } }
}

function writeSettings(worktree, settings) {
  if (spawnSync("git", ["-C", worktree, "check-ignore", "--quiet", SETTINGS_FILE]).status !== 0) {
    throw new UsageError(`add ${SETTINGS_FILE} to .gitignore, because the script writes it into the worktree`)
  }
  const path = join(worktree, SETTINGS_FILE)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`)
}

// A worker may write to the Git folder, so the turns and logs stay outside every folder that it can change.
function stateFolder(common) {
  const state = process.env.XDG_STATE_HOME || join(homedir(), ".local/state")
  const id = createHash("sha256").update(common).digest("hex").slice(0, 12)
  return join(state, "clauder-worker", `${basename(dirname(common))}-${id}`)
}

// Hard links make the claim atomic, so two scripts that start together cannot take the same turn.
function claimTurn(folder, models, details) {
  mkdirSync(folder, { recursive: true })
  const draft = join(folder, `draft-${process.pid}`)
  try {
    for (;;) {
      const turns = readdirSync(folder).filter(file => /^\d+\.json$/.test(file))
      const used = turns.map(file => JSON.parse(readFileSync(join(folder, file), "utf8")).model)
      const count = ({ model }) => used.filter(name => name === model).length
      const choice = models.reduce((best, entry) => (count(entry) < count(best) ? entry : best))
      const turn = Math.max(0, ...turns.map(file => Number.parseInt(file, 10))) + 1
      writeFileSync(draft, `${JSON.stringify({ model: choice.model, ...details })}\n`)
      try {
        linkSync(draft, join(folder, `${turn}.json`))
        return { ...choice, turn }
      } catch (cause) {
        if (cause.code !== "EEXIST") throw cause
      }
    }
  } finally {
    rmSync(draft, { force: true })
  }
}

function startProblem(event, model, config) {
  if (event.model !== model) return `the session runs on ${event.model} instead of ${model}`
  const missing = config.requiredTools.filter(tool => !event.tools.includes(tool))
  return missing.length ? `the worker has no web access, missing tools: ${missing.join(", ")}` : undefined
}

async function runWorker({ session, choice, worktree, prompt, config, logs }) {
  const args = [
    "-p", "--name", session, "--model", choice.model, "--effort", choice.effort, "--permission-mode", "dontAsk",
    "--allowedTools", config.allowedTools.join(","), "--disallowedTools", config.disallowedTools.join(","),
    "--strict-mcp-config", "--mcp-config", JSON.stringify({ mcpServers: config.mcpServers }),
    "--output-format", "stream-json", "--verbose", prompt,
  ]
  const environment = { ...process.env, ...config.environment }
  for (const name of config.removedEnvironment) delete environment[name]
  let child
  let problem
  const stop = () => {
    try {
      if (child?.pid) process.kill(-child.pid, "SIGTERM")
    } catch (cause) {
      if (cause.code !== "ESRCH") throw cause
    }
  }
  const interrupt = signal => {
    problem = `stopped by ${signal}`
    stop()
  }
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"]
  for (const signal of signals) process.on(signal, interrupt)
  // clauder can be a shell function, which only an interactive shell defines. Without job control
  // (set +m) every process stays in one group, so stopping the group leaves no session behind.
  child = spawn(process.env.SHELL || "/bin/sh", ["-ic", 'set +m; clauder "$@"', "clauder", ...args], {
    cwd: worktree, env: environment, detached: true, stdio: ["ignore", "pipe", "pipe"],
  })
  const closed = new Promise((done, fail) => child.once("error", fail).once("close", done))
  closed.catch(() => {})
  child.stderr.pipe(createWriteStream(`${logs}.err`, { flags: "wx" }))
  const events = createWriteStream(`${logs}.jsonl`, { flags: "wx" })
  let started = false
  let result
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      events.write(`${line}\n`)
      if (!line.startsWith("{")) continue
      const event = JSON.parse(line)
      if (event.type === "system" && event.subtype === "init") {
        started = true
        problem ??= startProblem(event, choice.model, config)
        if (problem) stop()
      }
      if (event.type === "result") result = event
    }
    const code = await closed
    if (!problem && !started) problem = `clauder did not start a session (exit code ${code})`
    if (!problem && (!result || result.is_error || code !== 0)) problem = `the run ended with exit code ${code}, ${result?.subtype ?? "without a result"}`
  } finally {
    events.end()
    for (const signal of signals) process.off(signal, interrupt)
  }
  return { problem, result }
}

async function main() {
  const options = readOptions(process.argv.slice(2))
  if (options.help) return console.log(HELP)
  const common = git(process.cwd(), "rev-parse", "--path-format=absolute", "--git-common-dir")
  const checkout = dirname(common)
  const config = readConfig(git(process.cwd(), "rev-parse", "--show-toplevel"))
  const models = config.models.filter(({ model }) => !options.exclude.includes(model))
  if (!models.length) throw new UsageError("every model is excluded")
  let brief
  try {
    brief = readFileSync(options.brief, "utf8").trim()
  } catch (cause) {
    throw new UsageError(`cannot read the brief: ${cause.message}`)
  }
  if (!brief) throw new UsageError("the brief is empty")
  const worktree = openWorktree(checkout, options.branch, options.base ?? config.base, config)
  writeSettings(worktree, limitToWorktree(config.settings, worktree, common))
  const folder = stateFolder(common)
  const choice = claimTurn(folder, models, { name: options.name, branch: options.branch })
  const session = `${options.name}-${choice.model}`
  const prompt = [
    readFileSync(RULES_FILE, "utf8").trim(),
    `# A futás adatai\n\n- Munkamenetneved: \`${session}\`\n- Az indító munkamenet neve: \`${options["report-to"]}\`\n- Ág: \`${options.branch}\``,
    `# A feladat\n\n${brief}`,
  ].join("\n\n")
  const logs = join(folder, String(choice.turn))
  console.error(`started ${session} in ${worktree}, log: ${logs}.jsonl`)
  const { problem, result } = await runWorker({ session, choice, worktree, prompt, config, logs })
  console.log(JSON.stringify({
    status: problem ? "failed" : "finished", session, model: choice.model, sessionId: result?.session_id,
    worktree, branch: options.branch, log: `${logs}.jsonl`, error: problem, finalMessage: result?.result,
  }, null, 2))
  if (problem) process.exitCode = 1
}

main().catch(cause => {
  console.error(`clauder-worker: ${cause.message}`)
  process.exitCode = cause instanceof UsageError ? 2 : 1
})
