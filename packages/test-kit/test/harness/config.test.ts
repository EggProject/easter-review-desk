import { writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import playwright from "../../playwright.config.ts"
import { config, decodeConfig, fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { startStaticServer } from "@easter-review-desk/browser-harness/browser/static-server"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

it.effect("uses shared browser conditions and temporary output with exact headed screenshots", () => Effect.sync(() => {
  const { outputDirectoryName, reporter, ...options } = config.playwright
  expect(playwright).toMatchObject({
    ...options,
    outputDir: join(tmpdir(), outputDirectoryName),
    reporter: [[reporter]],
    use: { ...config.browser, browserName: "chromium", headless: false, locale: "hu-HU", timezoneId: "Europe/Budapest" },
    updateSnapshots: "none",
    expect: {
      toHaveScreenshot: { animations: "disabled", caret: config.caret, maxDiffPixels: 0, scale: "device", threshold: 0 },
      toMatchSnapshot: { maxDiffPixels: 0, threshold: 0 },
    },
  })
  expect(Object.isFrozen(config.browser.viewport)).toBe(true)
  expect(Object.isFrozen(config.stdio.bundle)).toBe(true)
}))

it.effect("requires a parallel Vitest allocation and rejects unknown settings", () => Effect.sync(() => {
  for (const vitestWorkers of [2, 2 ** 31 - 1]) {
    expect(decodeConfig({ ...config, vitestWorkers }).vitestWorkers).toBe(vitestWorkers)
  }
  for (const vitestWorkers of [undefined, null, false, "4", -1, 0, 1, 1.5, 2 ** 31, Infinity, NaN, Number.MAX_SAFE_INTEGER]) {
    expect(() => decodeConfig({ ...config, vitestWorkers })).toThrow()
  }
  expect(() => decodeConfig({ ...config, vitestWorker: config.vitestWorkers })).toThrow()
}))

it.effect("rejects incomplete or unsafe input at every level", () => Effect.sync(() => {
  const invalid = (input: unknown) => { expect(() => decodeConfig(input)).toThrow() }
  invalid(null)
  invalid({ ...config, playwright: { ...config.playwright, workers: undefined } })
  for (const key of ["coordinateDigits", "seekDigits"]) {
    for (const value of [-1, 1.5, 101]) invalid({ ...config, scenarios: { ...config.scenarios, [key]: value } })
    for (const value of [0, 100]) {
      expect(decodeConfig({ ...config, scenarios: { ...config.scenarios, [key]: value } }).scenarios).toHaveProperty(key, value)
    }
  }
  invalid({ ...config, extra: true })
  const complete = { ...config, playwright: { ...config.playwright, workers: 2 } }
  for (const [section, values] of Object.entries(complete)) {
    invalid({ ...config, [section]: undefined })
    if (typeof values !== "object") continue
    invalid({ ...config, [section]: { ...values, typo: true } })
    for (const key of Object.keys(values)) {
      const omitted = { ...config, [section]: Object.fromEntries(Object.entries(values).filter(([name]) => name !== key)) }
      if (section === "playwright" && key === "workers") {
        expect(decodeConfig(omitted).playwright).not.toHaveProperty("workers")
      } else invalid(omitted)
    }
  }
  for (const change of [
    { retries: -1 }, { retries: 1 }, { workers: 0 }, { workers: 1.5 }, { reporter: "unknown" },
    { testDir: "../outside" }, { outputDirectoryName: ".." }, { outputDirectoryName: "/tmp" },
    { testDir: "./nested./browser" }, { outputDirectoryName: "out." },
    { snapshotPathTemplate: "goldens./{testFileDir}/{arg}{ext}" }, { snapshotPathTemplate: "{arg}" },
    ...["all", "changed", "missing", "default", "", null].map((updateSnapshots) => ({ updateSnapshots })),
  ]) invalid({ ...config, playwright: { ...config.playwright, ...change } })
  for (const change of [
    { viewport: { ...config.browser.viewport, width: 0 } }, { viewport: { height: 1 } },
    { deviceScaleFactor: 0 }, { deviceScaleFactor: Infinity }, { deviceScaleFactor: "1" },
    { reducedMotion: "automatic" }, { reducedMotion: false }, { reducedMotion: null },
  ]) invalid({ ...config, browser: { ...config.browser, ...change } })
  for (const change of [
    { host: "0.0.0.0" }, { host: "127.1.example" }, { host: "127.0.0.256" }, { scheme: "https" },
    { assetPort: 1 }, { port: -1 }, { port: 65536 }, { port: 0.1 }, { keepAliveIntervalMs: 2 ** 31 },
  ]) invalid({ ...config, fixtures: { ...config.fixtures, ...change } })
  for (const change of [
    { runner: "/opt/../bun" }, { runner: "/opt/\0/bun" }, { runner: "/opt/bun/" },
    { runner: "" }, { runner: "../bun" }, { runner: "node" }, { childTimeoutMs: -1 }, { probeTimeoutMs: 0 },
    { killSignal: "SIGSTOP" }, { bundle: { ...config.stdio.bundle, throw: true } },
    { bundle: { ...config.stdio.bundle, entry: "../[name]" } }, { bundle: { ...config.stdio.bundle, splitting: "true" } },
  ]) invalid({ ...config, stdio: { ...config.stdio, ...change } })
  for (const goldenReaderTag of ["golden-reader", "@Golden", "@golden.reader", "@golden|all", "@", "@-x", "", 1]) {
    invalid({ ...config, goldenReaderTag })
  }
  expect(decodeConfig({ ...config, goldenReaderTag: "@a1-b" }).goldenReaderTag).toBe("@a1-b")
  for (const pinnedTheme of ["Klasszikus", "1theme", "-theme", "theme-", "a--b", "a_b", "a b", "", 1, null]) {
    invalid({ ...config, pinnedTheme })
  }
  for (const preferencesEvidence of ["../issue-1", "issue-0", "issue-3/file", "issue-", "", null, 545]) {
    invalid({ ...config, preferencesEvidence })
  }
  for (const pinnedTheme of ["klasszikus", "a1-b2"]) expect(decodeConfig({ ...config, pinnedTheme }).pinnedTheme).toBe(pinnedTheme)
  for (const key of Object.keys(config.harness)) invalid({ ...config, harness: { ...config.harness, [key]: "" } })
  for (const port of [0, 65535]) {
    expect(decodeConfig({ ...config, fixtures: { ...config.fixtures, port } }).fixtures.port).toBe(port)
  }
}))

it.effect("accepts absolute Bun paths with spaces and rejects obsolete deadlines", () => Effect.sync(() => {
  const stdio = { ...config.stdio, runner: "/Users/Test User/.bun/bin/bun" }
  expect(decodeConfig({ ...config, stdio }).stdio).toEqual(stdio)
  for (const key of ["childTimeoutMs", "probeTimeoutMs"]) {
    expect(() => decodeConfig({ ...config, stdio: { ...stdio, [key]: 1 } })).toThrow()
  }
}))

it.effect("applies alternate JSON to both launchers and honors explicit scale", () => Effect.promise(async () => {
  const { width, height } = config.browser.viewport
  const browser = {
    viewport: { width: width + 1, height: height + 1 },
    deviceScaleFactor: config.browser.deviceScaleFactor + 1,
    reducedMotion: config.browser.reducedMotion === "reduce" ? "no-preference" : "reduce",
  }
  const outputDirectoryName = config.playwright.outputDirectoryName + "-alternate"
  const reporter = config.playwright.reporter === "dot" ? "line" : "dot"
  const workers = config.playwright.workers === 1 ? 2 : 1
  const settings = { ...config, browser, playwright: { ...config.playwright, outputDirectoryName, workers, reporter } }
  const launch = vi.fn().mockRejectedValue(new Error("stop before Chrome"))
  vi.resetModules()
  vi.doMock("@easter-review-desk/browser-harness/config/shared.json", () => ({ default: settings }))
  vi.doMock("@playwright/test", async (original) => ({
    ...await original<typeof import("@playwright/test")>(),
    chromium: { launchPersistentContext: launch },
  }))
  try {
    const alternate = (await import("../../playwright.config.ts")).default
    expect(alternate.outputDir).toBe(join(tmpdir(), outputDirectoryName))
    expect(alternate).toMatchObject({ workers, reporter: [[reporter]] })
    expect(alternate.use).toMatchObject(browser)
    const { launchChromeWithExtension } = await import("@easter-review-desk/browser-harness/browser/extension-loader")
    for (const scale of [undefined, 1]) {
      await expect(launchChromeWithExtension("fixture", scale)).rejects.toThrow("stop before Chrome")
      expect(launch).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({
        headless: false, viewport: browser.viewport, deviceScaleFactor: scale ?? browser.deviceScaleFactor,
        reducedMotion: browser.reducedMotion,
      }))
    }
    await expect(launchChromeWithExtension("fixture", null)).rejects.toThrow("stop before Chrome")
    expect(launch).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({
      headless: false, viewport: null, deviceScaleFactor: undefined, reducedMotion: browser.reducedMotion,
    }))
  } finally {
    vi.doUnmock("@easter-review-desk/browser-harness/config/shared.json")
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

it.effect("registers the configured viewport for batch snapshot tests", () => Effect.promise(async () => {
  const { width, height } = config.browser.viewport
  const viewport = { width: width === 1 ? 2 : width - 1, height: height === 1 ? 2 : height - 1 }
  const use = vi.fn()
  vi.resetModules()
  vi.doMock("@easter-review-desk/browser-harness/config/shared.json", () => ({
    default: { ...config, browser: { ...config.browser, viewport } },
  }))
  vi.doMock("../../browser/batch-results/fixture.ts", () => ({ test: Object.assign(vi.fn(), { use }) }))
  try {
    await import("../../browser/batch-results/snapshot-release.spec.ts")
    expect(use).toHaveBeenCalledWith(expect.objectContaining({ viewport }))
  } finally {
    vi.doUnmock("../../browser/batch-results/fixture.ts")
    vi.doUnmock("@easter-review-desk/browser-harness/config/shared.json")
    vi.resetModules()
  }
}))
