import { spawn, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { createConnection } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { openChromeWindow } from "../../../src/window/control/chrome-window.ts"
import { launchChromeApp } from "../../../src/window/launch/chrome.ts"

const extensionPath = fileURLToPath(new URL(".", import.meta.url))
const profile = fileURLToPath(new URL("profile with spaces/", import.meta.url))
const address = "http://127.0.0.1:32123/?review=cart"
const bootstrap = new URL("../../../src/window/launch/blank.html", import.meta.url).href
const fakeCommand = [fileURLToPath(new URL("fake-chrome.ts", import.meta.url)), extensionPath, address, bootstrap]

type StartChrome = NonNullable<Parameters<typeof launchChromeApp>[1]>

function startFakeChrome(binary: string, { stdio }: Parameters<StartChrome>[2], ...args: string[]) {
  return spawn(binary, [...fakeCommand, ...args], { stdio: [stdio[0], stdio[1], "inherit", stdio[3], stdio[4]] })
}

it("opens the requested URL in app mode and loads and configures the extension before navigation on each launch", async () => {
  const starts: string[][] = []
  for (let launch = 0; launch < 2; launch++) {
    const app = await launchChromeApp({ address, profile, extensionPath, executable: process.execPath }, (binary, args, options) => {
      starts.push(args)
      return startFakeChrome(binary, options)
    })
    expect(app).toHaveProperty("extensionId", "desk-extension")
    if ("isError" in app) throw new Error(app.content[0].text)
    try {
      expect(app.targetId).toBe("page")
      expect(app.sessionId).toBe("app")
      expect(await Promise.race([app.targetClosed, Promise.resolve("open")])).toBe("open")
      await expect(app.send("Target.detachFromTarget", { sessionId: app.sessionId })).resolves.toEqual({})
      await expect(app.send("Target.activateTarget", { targetId: app.targetId })).resolves.toEqual({})
      await expect(app.targetClosed).resolves.toBeUndefined()
    } finally {
      await app.close()
    }
  }
  const isolated = `--user-data-dir=${profile.replace(/\/$/, "")}`
  const start = [
    isolated,
    "--remote-debugging-pipe",
    "--enable-unsafe-extension-debugging",
    "--no-first-run",
    "--no-default-browser-check",
    `--app=${bootstrap}`,
  ]
  expect(starts).toEqual([start, start])
})

it("focuses the owned Chrome target through one pipe reader and closes on target destruction", async ({ onTestFinished }) => {
  let chrome: ChildProcess | undefined
  const app = await openChromeWindow({ address, profile, extensionPath, executable: process.execPath }, (binary, _args, options) => {
    chrome = startFakeChrome(binary, options, "owner")
    return chrome
  })
  if ("isError" in app) throw new Error(app.content[0].text)
  onTestFinished(() => app.close())
  expect(chrome?.stdio[4]?.listenerCount("data")).toBe(1)
  expect(await Promise.race([app.closed, Promise.resolve("open")])).toBe("open")
  await app.focus()
  await expect(app.closed).resolves.toBeUndefined()
  expect(chrome?.signalCode).toBe("SIGTERM")
})

it("refuses passive connections before sending SIGTERM on target destruction", async ({ onTestFinished }) => {
  const directory = await mkdtemp(join(tmpdir(), "desk-window-"))
  const unix = join(directory, "focus")
  const server = Bun.serve({ unix, fetch: () => new Response() })
  let stopping: Promise<void> | undefined
  const stop = () => stopping ??= server.stop(true)
  let refused = false
  let refusedAtTermination: boolean | undefined
  async function connect() {
    const socket = createConnection(unix)
    try {
      await once(socket, "connect")
    } finally {
      socket.destroy()
    }
  }
  try {
    await connect()
    const app = await openChromeWindow({ address, profile, extensionPath, executable: process.execPath }, (binary, _args, options) => {
      const chrome = startFakeChrome(binary, options, "owner")
      const kill = chrome.kill.bind(chrome)
      chrome.kill = (signal) => {
        refusedAtTermination = refused
        return kill(signal)
      }
      return chrome
    }, async () => {
      await stop()
      await expect(connect()).rejects.toThrow(/ECONNREFUSED|ENOENT/)
      refused = true
    })
    if ("isError" in app) throw new Error(app.content[0].text)
    onTestFinished(() => app.close())
    await app.focus()
    await app.closed
    expect(refusedAtTermination).toBe(true)
  } finally {
    await stop()
    await rm(directory, { recursive: true, force: true })
  }
})

it("gives the exact tool answer when the Chrome executable is missing", async () => {
  const executable = fileURLToPath(new URL("missing/google-chrome", import.meta.url))
  expect(await launchChromeApp({ address, profile, extensionPath, executable })).toEqual({
    isError: true,
    content: [{ type: "text", text: "Hiba: a Review Desk felülete Chrome-ot kíván" }],
  })
})

it("rejects a non-HTTP Desk address before starting Chrome", async () => {
  await expect(launchChromeApp({ address: "file:///desk", profile, extensionPath }, () => {
    throw new Error("Chrome must not start")
  })).rejects.toThrow("The Desk address must be an HTTP or HTTPS URL")
})
