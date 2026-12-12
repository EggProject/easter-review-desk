import { execFile } from "node:child_process"
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { expect, test } from "vitest"

const exec = promisify(execFile)
const launcher = `import { main } from ${JSON.stringify(new URL("./open-prototype.ts", import.meta.url).href)}
let remover
const { FAKE_SERVER_CLOSE_ERROR, FAKE_PROFILE_REMOVE_ERROR } = process.env
if (FAKE_SERVER_CLOSE_ERROR || FAKE_PROFILE_REMOVE_ERROR) {
  const { Server } = await import("node:http")
  Server.prototype.listen = function () {
    Object.defineProperty(this, "listening", { value: true })
    queueMicrotask(() => this.emit("listening"))
    return this
  }
  Server.prototype.address = () => ({ port: 8080 })
  Server.prototype.close = (callback) => {
    const error = FAKE_SERVER_CLOSE_ERROR
      ? new Error(FAKE_SERVER_CLOSE_ERROR)
      : undefined
    callback(error)
  }
  Server.prototype.closeAllConnections = () => {}
  if (FAKE_PROFILE_REMOVE_ERROR) {
    remover = async () => {
      throw new Error(FAKE_PROFILE_REMOVE_ERROR)
    }
  }
}
process.exitCode = await main(process.argv[2], process.argv[3], remover)
`

const fakeChrome = String.raw`#!/usr/bin/env node
const { appendFileSync, writeSync } = require("node:fs")
const { Socket } = require("node:net")

const mode = process.env.FAKE_CHROME_MODE
const log = (event) => appendFileSync(process.env.FAKE_CHROME_LOG, JSON.stringify(event) + "\n")
const reply = (message) => writeSync(4, JSON.stringify(message) + "\0")
const args = process.argv.slice(2)
log({ args })

process.on("SIGTERM", () => {
  log({ stopped: true })
  process.exit(0)
})

async function handle(request) {
  const { id, method, params } = request
  log({ method, params })
  if (method === "Extensions.loadUnpacked") {
    if (mode === "load-error") {
      reply({ id, error: { message: "Load failed" } })
      return
    }
    reply({ id, result: { id: "fake-extension" } })
    return
  }
  if (mode === "early") process.exit(0)
  if (mode === "interrupt-before-open") {
    process.kill(process.ppid, "SIGINT")
    return
  }
  if (mode === "target-error") {
    reply({ id, error: { message: "Target failed" } })
    return
  }
  if (mode === "cleanup-error") {
    reply({ id, result: { targetId: "fake-tab" } })
    process.exit(0)
  }
  const response = await fetch(params.url)
  const escape = await fetch(params.url + "%2e%2e%2foutside.txt")
  log({
    status: response.status,
    type: response.headers.get("content-type"),
    body: await response.text(),
    escape: escape.status,
  })
  reply({ id, result: { targetId: "fake-tab" } })
  if (mode === "SIGINT" || mode === "SIGTERM") {
    process.kill(process.ppid, mode)
    return
  }
  process.exit(0)
}

let buffer = ""
new Socket({ fd: 3, readable: true, writable: false }).setEncoding("utf8").on("data", (chunk) => {
  buffer += chunk
  const messages = buffer.split("\0")
  buffer = messages.pop()
  for (const message of messages) {
    handle(JSON.parse(message)).catch((error) => {
      log({ error: error.message })
      process.exit(1)
    })
  }
})
`

async function setup(root: string) {
  const prototype = join(root, "prototype")
  const extension = join(root, "extension")
  const profiles = join(root, "profiles")
  const chrome = join(root, "fake-chrome.cjs")
  const entry = join(root, "launcher.mjs")
  await Promise.all([mkdir(prototype), mkdir(extension), mkdir(profiles)])
  await Promise.all([
    writeFile(join(prototype, "index.html"), "<h1>Review Desk</h1>"),
    writeFile(join(root, "outside.txt"), "outside the prototype"),
    writeFile(join(extension, "manifest.json"), "{}"),
    writeFile(chrome, fakeChrome),
    writeFile(entry, launcher),
  ])
  await chmod(chrome, 0o755)
  return { prototype, extension, profiles, chrome, entry }
}

type LaunchCase = {
  mode: string
  error?: string
  missing?: "chrome" | "prototype" | "extension"
  opened?: boolean
  stopped?: boolean
  reachedTarget?: boolean
  closeError?: string
  removeError?: string
}

const cases: LaunchCase[] = [
  { mode: "normal", opened: true, reachedTarget: true },
  { mode: "SIGINT", opened: true, stopped: true, reachedTarget: true },
  { mode: "interrupt-before-open", stopped: true, reachedTarget: true },
  { mode: "SIGTERM", opened: true, stopped: true, reachedTarget: true },
  {
    mode: "early",
    error: "Chrome closed the debugging pipe",
    reachedTarget: true,
  },
  { mode: "load-error", error: "Load failed", stopped: true },
  {
    mode: "target-error",
    error: "Target failed",
    stopped: true,
    reachedTarget: true,
  },
  { mode: "missing-chrome", missing: "chrome", error: "ENOENT" },
  {
    mode: "missing-prototype",
    missing: "prototype",
    error: '"npm run build" in docs/prototype',
  },
  {
    mode: "missing-extension",
    missing: "extension",
    error: '"npm run build" in docs/extension',
  },
]

async function runCase(
  root: string,
  fixture: Awaited<ReturnType<typeof setup>>,
  scenario: LaunchCase
) {
  const log = join(root, `${scenario.mode}.jsonl`)
  await writeFile(log, "")
  const path = (key: "prototype" | "extension" | "chrome") =>
    scenario.missing === key ? join(root, "missing") : fixture[key]
  const result = await exec(
    process.execPath,
    [fixture.entry, path("prototype"), path("extension")],
    {
      env: {
        ...process.env,
        TMPDIR: fixture.profiles,
        CHROME_PATH: path("chrome"),
        FAKE_CHROME_MODE: scenario.mode,
        FAKE_CHROME_LOG: log,
        FAKE_SERVER_CLOSE_ERROR: scenario.closeError,
        FAKE_PROFILE_REMOVE_ERROR: scenario.removeError,
      },
      timeout: 5000,
    }
  ).then(
    ({ stderr }) => ({ code: 0, stderr }),
    ({ code, stderr }: { code: unknown; stderr: string }) => ({ code, stderr })
  )
  expect(result.code, scenario.mode + ": " + result.stderr).toBe(
    scenario.error ? 1 : 0
  )
  const cleanupError = scenario.closeError ?? scenario.removeError
  if (cleanupError) expect(result.stderr).toBe(cleanupError + "\n")
  else if (scenario.error) expect(result.stderr).toContain(scenario.error)
  else expect(result.stderr).toBe("")
  if (!scenario.removeError) expect(await readdir(fixture.profiles)).toEqual([])
  const lines = (await readFile(log, "utf8")).trim()
  return lines
    ? lines.split("\n").map((line) => JSON.parse(line) as unknown)
    : []
}

function expectChrome(
  events: unknown[],
  fixture: Awaited<ReturnType<typeof setup>>,
  scenario: LaunchCase
) {
  const expected: unknown[] = [
    {
      args: expect.arrayContaining([
        expect.stringContaining(`--user-data-dir=${fixture.profiles}`),
        "about:blank",
      ]),
    },
    { method: "Extensions.loadUnpacked", params: { path: fixture.extension } },
  ]
  if (scenario.reachedTarget) {
    expected.push({
      method: "Target.createTarget",
      params: {
        url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:[1-9]\d*\/$/),
      },
    })
  }
  if (scenario.opened) {
    expected.push({
      status: 200,
      type: "text/html; charset=utf-8",
      body: "<h1>Review Desk</h1>",
      escape: 404,
    })
  }
  if (scenario.stopped) expected.push({ stopped: true })
  expect(events, scenario.mode).toEqual(expected)
}

test("launches fake Chrome, opens the prototype, and cleans up on every exit path", async () => {
  const root = await mkdtemp(join(tmpdir(), "review-desk-launch-test-"))
  try {
    const fixture = await setup(root)
    for (const scenario of cases) {
      const events = await runCase(root, fixture, scenario)
      if (scenario.missing) expect(events, scenario.mode).toEqual([])
      else expectChrome(events, fixture, scenario)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 20000)

test("prints only the cleanup error message and exits with code 1", async () => {
  const root = await mkdtemp(join(tmpdir(), "review-desk-launch-test-"))
  try {
    const fixture = await setup(root)
    const error = "Profile removal failed"
    const scenario = {
      mode: "cleanup-error",
      error,
      removeError: error,
      reachedTarget: true,
    }
    const events = await runCase(root, fixture, scenario)
    expectChrome(events, fixture, scenario)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("reports a server close failure and removes the profile", async () => {
  const root = await mkdtemp(join(tmpdir(), "review-desk-launch-test-"))
  try {
    const fixture = await setup(root)
    const error = "Server close failed"
    const scenario = {
      mode: "cleanup-error",
      error,
      closeError: error,
      reachedTarget: true,
    }
    const events = await runCase(root, fixture, scenario)
    expectChrome(events, fixture, scenario)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
