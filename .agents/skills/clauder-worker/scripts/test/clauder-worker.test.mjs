import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const script = fileURLToPath(new URL("../clauder-worker.mjs", import.meta.url))
const settings = { sandbox: { enabled: true, allowUnsandboxedCommands: false, filesystem: { denyRead: ["~/"] } } }
const defaults = {
  models: [{ model: "one", effort: "high" }, { model: "two", effort: "high" }],
  base: "main", prepare: [], allowedTools: ["Read", "WebSearch"], disallowedTools: ["Bash(git push *)"],
  requiredTools: ["WebSearch"], mcpServers: {}, removedEnvironment: ["GH_TOKEN"], environment: { ADDED: "yes" }, settings,
}

// A stand-in for clauder: it records its arguments and folder, then prints the events of a session.
const fake = `#!${process.execPath}
const { appendFileSync } = require("node:fs")
const args = process.argv.slice(2)
const value = name => args[args.indexOf(name) + 1]
appendFileSync(process.env.FAKE_CALLS, JSON.stringify({ args, cwd: process.cwd(), token: process.env.GH_TOKEN, added: process.env.ADDED }) + "\\n")
const print = event => console.log(JSON.stringify(event))
print({ type: "system", subtype: "init", model: process.env.FAKE_MODEL || value("--model"), tools: (process.env.FAKE_TOOLS ?? "WebSearch").split(",") })
if (process.env.FAKE_SOCKET) require("node:net").connect(process.env.FAKE_SOCKET)
else print({ type: "result", subtype: "success", is_error: false, session_id: "id", result: "status: success" })
`

function sandbox(t, { config = {}, ignore = ".claude/settings.local.json\n" } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "cw-")))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const repo = join(root, "repo")
  mkdirSync(join(repo, ".agents/config"), { recursive: true })
  mkdirSync(join(root, "bin"))
  writeFileSync(join(root, "bin/clauder"), fake, { mode: 0o755 })
  writeFileSync(join(root, "brief.md"), "Írd meg a tesztet.\n")
  writeFileSync(join(repo, ".gitignore"), ignore)
  writeFileSync(join(repo, ".agents/config/clauder-worker.json"), JSON.stringify({ ...defaults, ...config }))
  writeFileSync(join(repo, ".agents/config/folders.json"), JSON.stringify({
    "worktree-folder": "../work", paths: { "work worktree": "<worktree-folder>/<branch>" },
  }))
  const git = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { stdio: "pipe" })
  git("init", "-q", "-b", "main")
  git("add", "-A")
  git("commit", "-q", "--no-verify", "-m", "start")
  const calls = join(root, "calls")
  return {
    root, repo, calls: () => readFileSync(calls, "utf8").trim().split("\n").map(line => JSON.parse(line)),
    start(args, env = {}) {
      const child = spawn(process.execPath, [script, ...args], {
        cwd: repo, env: { ...process.env, SHELL: "/bin/sh", PATH: `${join(root, "bin")}:${process.env.PATH}`, FAKE_CALLS: calls, XDG_CONFIG_HOME: root, XDG_STATE_HOME: join(root, "state"), GH_TOKEN: "secret", GIT_CONFIG_GLOBAL: "/dev/null", ...env },
      })
      let stdout = "", stderr = ""
      child.stdout.on("data", data => { stdout += data })
      child.stderr.on("data", data => { stderr += data })
      return { child, done: once(child, "close").then(([code]) => ({ code, stdout, stderr })) }
    },
    worker(branch, ...extra) {
      return ["--name", "unit", "--branch", branch, "--brief", join(root, "brief.md"), "--report-to", "lead", ...extra]
    },
  }
}

test("starts a named print session in a new linked worktree", async t => {
  const box = sandbox(t)
  const { code, stdout, stderr } = await box.start(box.worker("feature")).done
  assert.equal(code, 0, stderr)
  const report = JSON.parse(stdout)
  assert.deepEqual([report.status, report.session, report.finalMessage], ["finished", "unit-one", "status: success"])
  const [{ args, cwd, token, added }] = box.calls()
  assert.deepEqual([token, added], [undefined, "yes"])
  assert.equal(cwd, join(box.root, "work/feature"))
  assert.equal(args[0], "-p")
  assert.equal(args[args.indexOf("--name") + 1], "unit-one")
  assert.equal(args[args.indexOf("--permission-mode") + 1], "dontAsk")
  assert.match(args.at(-1), /Az indító munkamenet neve: `lead`[\s\S]*Írd meg a tesztet\./)
  const written = JSON.parse(readFileSync(join(cwd, ".claude/settings.local.json"), "utf8"))
  assert.deepEqual(written.sandbox.filesystem, { denyRead: ["~/"], allowRead: [cwd, join(box.repo, ".git")] })
})

test("gives the models equal shares, also when workers start together", async t => {
  const box = sandbox(t)
  const runs = await Promise.all(["a", "b", "c", "d", "e", "f"].map(branch => box.start(box.worker(branch)).done))
  for (const { code, stderr } of runs) assert.equal(code, 0, stderr)
  const models = runs.map(({ stdout }) => JSON.parse(stdout).model)
  assert.deepEqual(models.toSorted(), ["one", "one", "one", "two", "two", "two"])
  const [folder] = readdirSync(join(box.root, "state/clauder-worker"))
  assert.deepEqual(readdirSync(join(box.root, "state/clauder-worker", folder)).filter(file => file.startsWith("draft")), [])
  assert.equal(existsSync(join(box.repo, ".git/clauder-worker")), false)
})

test("an excluded model gets no work and the other one catches up later", async t => {
  const box = sandbox(t)
  const models = []
  for (const extra of [["--exclude", "one"], ["--exclude", "one"], [], []]) {
    models.push(JSON.parse((await box.start(box.worker("same", ...extra)).done).stdout).model)
  }
  assert.deepEqual(models, ["two", "two", "one", "one"])
  assert.equal((await box.start(box.worker("same", "--exclude", "one", "--exclude", "two")).done).code, 2)
})

test("refuses the main checkout, an unignored settings file and an open sandbox", async t => {
  const main = sandbox(t)
  const refused = await main.start(main.worker("main")).done
  assert.equal(refused.code, 2)
  assert.match(refused.stderr, /main checkout/)
  const unignored = sandbox(t, { ignore: "" })
  assert.match((await unignored.start(unignored.worker("feature")).done).stderr, /to \.gitignore/)
  const open = sandbox(t, { config: { settings: { sandbox: { enabled: false } } } })
  assert.match((await open.start(open.worker("feature")).done).stderr, /sandbox must be enabled/)
  const readable = sandbox(t, { config: { settings: { sandbox: { ...settings.sandbox, filesystem: {} } } } })
  assert.match((await readable.start(readable.worker("feature")).done).stderr, /must deny reading/)
  for (const box of [main, unignored, open, readable]) assert.equal(existsSync(join(box.root, "calls")), false)
})

test("fails a run without web access or on another model", async t => {
  const box = sandbox(t)
  const offline = await box.start(box.worker("feature"), { FAKE_TOOLS: "Read" }).done
  assert.equal(offline.code, 1)
  assert.match(JSON.parse(offline.stdout).error, /no web access, missing tools: WebSearch/)
  const other = await box.start(box.worker("feature"), { FAKE_MODEL: "three" }).done
  assert.equal(other.code, 1)
  assert.match(JSON.parse(other.stdout).error, /runs on three/)
})

test("a missing clauder and wrong options are errors", async t => {
  const box = sandbox(t)
  rmSync(join(box.root, "bin/clauder"))
  const missing = await box.start(box.worker("feature"), { PATH: "/usr/bin:/bin" }).done
  assert.equal(missing.code, 1)
  assert.match(JSON.parse(missing.stdout).error, /did not start a session/)
  assert.equal((await box.start(["--name", "unit"]).done).code, 2)
  assert.equal((await box.start([...box.worker("feature"), "--unknown"]).done).code, 2)
})

test("stopping the script stops the worker process too", async t => {
  const box = sandbox(t)
  const socket = join(box.root, "s")
  const server = createServer().listen(socket)
  t.after(() => server.close())
  const { child, done } = box.start(box.worker("feature"), { FAKE_SOCKET: socket })
  const [connection] = await once(server, "connection")
  connection.on("error", () => {}).resume()
  const gone = once(connection, "close")
  child.kill("SIGTERM")
  await gone
  const { code, stdout } = await done
  assert.equal(code, 1)
  assert.match(JSON.parse(stdout).error, /stopped by SIGTERM/)
})
