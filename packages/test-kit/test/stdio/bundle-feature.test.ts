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
const probe = fileURLToPath(new URL("./bundle-probe.ts", import.meta.url))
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
      naming: { entry: "[dir]/[name].[ext]" },
      target: "bun",
      splitting: true,
      throw: false,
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

it.effect("starts a real stdio child with the bundled feature and removes the bundle", () => Effect.promise(async () => {
  const runner = process.env.npm_execpath
  const bun = runner && basename(runner) === "bun" ? runner : "bun"
  const { stderr } = await run(bun, [probe], { timeout: 4000 })
  expect(stderr).toBe("")
}))
