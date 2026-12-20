import { probeRunner } from "./probe-runner.ts"
import { config } from "../../src/config.ts"
import { rejects } from "node:assert/strict"
import { execFile } from "node:child_process"
import { access } from "node:fs/promises"
import { basename, join, parse } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { bundleStdioFeature, StdioBundleError } from "@easter-review-desk-mcp/test-kit/stdio/bundle-feature"
import { assert, expect, it } from "@effect/vitest"
import { Effect, Result } from "effect"
import { afterEach, vi } from "vitest"

const run = promisify(execFile)
const entry = fileURLToPath(new URL("../../src/stdio/feature-entry.ts", import.meta.url))
const feature = new URL("./probe-feature.ts", import.meta.url)

afterEach(() => {
  vi.unstubAllGlobals()
})

it.effect("constructs both entry outputs in the scoped bundle directory", () => Effect.gen(function* () {
  const build = vi.fn(({ outdir, entrypoints }: Bun.BuildConfig) => Promise.resolve({
    success: true,
    outputs: entrypoints.map((source) => ({
      kind: "entry-point",
      path: join(outdir ?? "", source.replace(/\.ts$/, ".js")),
    })),
  }))
  vi.stubGlobal("Bun", { build })
  const directory = yield* Effect.scoped(Effect.gen(function* () {
    const bundle = yield* bundleStdioFeature(feature)
    yield* Effect.promise(() => access(bundle.directory))
    expect(build).toHaveBeenCalledWith({
      entrypoints: [entry, fileURLToPath(feature)],
      outdir: bundle.directory,
      root: parse(entry).root,
      naming: { entry: config.stdio.bundle.entry },
      target: "bun",
      splitting: config.stdio.bundle.splitting,
      throw: config.stdio.bundle.throw,
    })
    expect(bundle.entryPath).toBe(join(bundle.directory, entry.replace(/\.ts$/, ".js")))
    expect(bundle.featurePath).toBe(join(bundle.directory, fileURLToPath(new URL("./probe-feature.js", import.meta.url))))
    return bundle.directory
  }))
  yield* Effect.promise(() => rejects(access(directory), { code: "ENOENT" }))
}))

it.effect("returns build diagnostics and removes the folder before the caller scope closes", () =>
  Effect.gen(function* () {
    const missing = new URL("./missing-feature.ts", import.meta.url)
    const diagnostic = `ModuleNotFound resolving ${fileURLToPath(missing)}`
    const build = vi.fn().mockResolvedValue({ success: false, logs: [{ message: diagnostic }], outputs: [] })
    vi.stubGlobal("Bun", { build })
    const result = yield* Effect.result(bundleStdioFeature(missing))
    assert(Result.isFailure(result))
    const error = result.failure
    assert(error instanceof StdioBundleError)
    expect(build).toHaveBeenCalledWith(expect.objectContaining({
      entrypoints: [entry, fileURLToPath(missing)],
      outdir: error.directory,
    }))
    expect(error.message).toContain(diagnostic)
    yield* Effect.promise(() => rejects(access(error.directory), { code: "ENOENT" }))
  }))

it.effect("uses only a Bun runner override", () => Effect.sync(() => {
  const override = join("/custom", basename(config.stdio.runner))
  expect(probeRunner(override)).toBe(override)
  for (const other of [undefined, "", "/custom/npm"]) expect(probeRunner(other)).toBe(config.stdio.runner)
}))

it.effect("rejects foreign fixture endpoints before importing the feature", () => Effect.promise(async (signal) => {
  for (const address of ["http://example.org", "https://localhost", "invalid"]) {
    await rejects(run(probeRunner(process.env.npm_execpath), [entry], {
      signal,
      env: {
        PATH: process.env.PATH,
        STDIO_FEATURE_MODULE: fileURLToPath(feature),
        STDIO_PROJECT_ADDRESS: address,
        STDIO_FIXTURE_ADDRESS: address,
      },
    }), /Expected a feature module, a project address and a loopback HTTP fixture/)
  }
}))
