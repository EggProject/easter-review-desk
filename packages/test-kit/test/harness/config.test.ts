import { writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import playwright from "../../playwright.config.ts"
import { config, decodeConfig, fixtureAddress } from "../../src/config.ts"
import { startStaticServer } from "../../src/browser/static-server.ts"
import { tempFolder } from "../../src/effect/temp-folder.ts"

it.effect("uses shared browser conditions and temporary output with exact headed screenshots", () => Effect.sync(() => {
  const { outputDirectoryName, reporter, ...options } = config.playwright
  expect(playwright).toMatchObject({
    ...options,
    outputDir: join(tmpdir(), outputDirectoryName),
    reporter: [[reporter]],
    use: { ...config.browser, browserName: "chromium", headless: false, locale: "hu-HU", timezoneId: "Europe/Budapest" },
    expect: { toHaveScreenshot: { animations: "disabled", caret: "hide", maxDiffPixels: 0, scale: "device", threshold: 0 } },
  })
  expect(Object.isFrozen(config.browser.viewport)).toBe(true)
  expect(Object.isFrozen(config.stdio.bundle)).toBe(true)
}))

it.effect("rejects incomplete or unsafe input at every level", () => Effect.sync(() => {
  const invalid = (input: unknown) => { expect(() => decodeConfig(input)).toThrow() }
  invalid(null)
  invalid({ ...config, extra: true })
  for (const [section, values] of Object.entries(config)) {
    invalid({ ...config, [section]: { ...values, typo: true } })
    for (const key of Object.keys(values)) {
      invalid({ ...config, [section]: Object.fromEntries(Object.entries(values).filter(([name]) => name !== key)) })
    }
  }
  for (const change of [
    { retries: -1 }, { retries: 1 }, { workers: 0 }, { workers: 1.5 }, { reporter: "unknown" },
    { testDir: "../outside" }, { outputDirectoryName: ".." }, { outputDirectoryName: "/tmp" },
    { testDir: "./nested./browser" }, { outputDirectoryName: "out." },
    { snapshotPathTemplate: "goldens./{testFileDir}/{arg}{ext}" }, { snapshotPathTemplate: "{arg}" },
  ]) invalid({ ...config, playwright: { ...config.playwright, ...change } })
  for (const change of [
    { viewport: { ...config.browser.viewport, width: 0 } }, { viewport: { height: 1 } },
    { deviceScaleFactor: 0 }, { deviceScaleFactor: Infinity }, { deviceScaleFactor: "1" },
  ]) invalid({ ...config, browser: { ...config.browser, ...change } })
  for (const change of [
    { host: "0.0.0.0" }, { host: "127.1.example" }, { host: "127.0.0.256" }, { scheme: "https" },
    { port: -1 }, { port: 65536 }, { port: 0.1 }, { keepAliveIntervalMs: 2 ** 31 },
  ]) invalid({ ...config, fixtures: { ...config.fixtures, ...change } })
  for (const change of [
    { runner: "/opt/../bun" }, { runner: "/opt/\0/bun" }, { runner: "/opt/bun/" },
    { runner: "" }, { runner: "../bun" }, { runner: "node" }, { childTimeoutMs: -1 }, { probeTimeoutMs: 0 },
    { killSignal: "SIGSTOP" }, { bundle: { ...config.stdio.bundle, throw: true } },
    { bundle: { ...config.stdio.bundle, entry: "../[name]" } }, { bundle: { ...config.stdio.bundle, splitting: "true" } },
  ]) invalid({ ...config, stdio: { ...config.stdio, ...change } })
  for (const key of Object.keys(config.harness)) invalid({ ...config, harness: { ...config.harness, [key]: "" } })
  for (const port of [0, 65535]) {
    expect(decodeConfig({ ...config, fixtures: { ...config.fixtures, port } }).fixtures.port).toBe(port)
  }
}))

it.effect("accepts absolute Bun paths with spaces and valid timer boundaries", () => Effect.sync(() => {
  const stdio = { ...config.stdio, runner: "/Users/Test User/.bun/bin/bun", childTimeoutMs: 1, probeTimeoutMs: 2 ** 31 - 1 }
  expect(decodeConfig({ ...config, stdio }).stdio).toEqual(stdio)
}))

it.effect("applies alternate JSON to both launchers and honors explicit scale", () => Effect.promise(async () => {
  const { width, height } = config.browser.viewport
  const browser = { viewport: { width: width + 1, height: height + 1 }, deviceScaleFactor: config.browser.deviceScaleFactor + 1 }
  const outputDirectoryName = config.playwright.outputDirectoryName + "-alternate"
  const reporter = config.playwright.reporter === "dot" ? "line" : "dot"
  const workers = config.playwright.workers === 1 ? 2 : 1
  const settings = { ...config, browser, playwright: { ...config.playwright, outputDirectoryName, workers, reporter } }
  const launch = vi.fn().mockRejectedValue(new Error("stop before Chrome"))
  vi.resetModules()
  vi.doMock("../../config/shared.json", () => ({ default: settings }))
  vi.doMock("@playwright/test", async (original) => ({
    ...await original<typeof import("@playwright/test")>(),
    chromium: { launchPersistentContext: launch },
  }))
  try {
    const alternate = (await import("../../playwright.config.ts")).default
    expect(alternate.outputDir).toBe(join(tmpdir(), outputDirectoryName))
    expect(alternate).toMatchObject({ workers, reporter: [[reporter]] })
    expect(alternate.use).toMatchObject(browser)
    const { launchChromeWithExtension } = await import("../../src/browser/extension-loader.ts")
    for (const scale of [undefined, 1]) {
      await expect(launchChromeWithExtension("fixture", scale)).rejects.toThrow("stop before Chrome")
      expect(launch).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({
        headless: false, viewport: browser.viewport, deviceScaleFactor: scale ?? browser.deviceScaleFactor,
      }))
    }
  } finally {
    vi.doUnmock("../../config/shared.json")
    vi.doUnmock("@playwright/test")
    vi.resetModules()
  }
}))

it.effect("serves a real loopback fixture on the assigned port", () => Effect.gen(function* () {
  const folder = yield* tempFolder
  yield* Effect.promise(() => writeFile(join(folder, "index.html"), "fixture"))
  const server = yield* Effect.acquireRelease(Effect.promise(() => startStaticServer(folder)),
    (running) => Effect.promise(() => running.close()))
  expect(server.url.startsWith(fixtureAddress + ":")).toBe(true)
  const port = Number(server.url.slice(fixtureAddress.length + 1))
  expect(port).toBeGreaterThan(0)
  if (config.fixtures.port !== 0) expect(port).toBe(config.fixtures.port)
  const body = yield* Effect.promise(async () => (await fetch(server.url)).text())
  expect(body).toBe("fixture")
}))
