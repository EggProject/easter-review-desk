import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { launchChromeApp } from "../../../src/window/launch/chrome.ts"

const extensionPath = fileURLToPath(new URL(".", import.meta.url))
const profile = fileURLToPath(new URL("profile with spaces/", import.meta.url))
const address = "http://127.0.0.1:32123/?review=cart"
const bootstrap = new URL("../../../src/window/launch/blank.html", import.meta.url).href

it("opens the requested URL in app mode and loads and configures the extension before navigation on each launch", async () => {
  const starts: string[][] = []
  for (let launch = 0; launch < 2; launch++) {
    const app = await launchChromeApp({ address, profile, extensionPath, executable: process.execPath }, (binary, args, options) => {
      starts.push(args)
      const command = [fileURLToPath(new URL("fake-chrome.ts", import.meta.url)), extensionPath, address, bootstrap]
      return spawn(binary, command, {
        stdio: [options.stdio[0], options.stdio[1], "inherit", options.stdio[3], options.stdio[4]],
      })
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
