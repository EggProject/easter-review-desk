import { deepStrictEqual, match, ok, rejects } from "node:assert/strict"
import { access } from "node:fs/promises"
import { bundleStdioFeature, StdioBundleError } from "@easter-review-desk-mcp/test-kit/stdio/bundle-feature"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/client"
import { Effect, Result } from "effect"

const success = Effect.gen(function* () {
  const directory = yield* Effect.scoped(Effect.gen(function* () {
    const { directory, entryPath, featurePath } = yield* bundleStdioFeature(new URL("./probe-feature.ts", import.meta.url))
    const address = "http://127.0.0.1"
    const { stderr } = yield* Effect.promise(() => runWireProcess({
      command: "bun",
      args: ["run", entryPath, "--server", address],
      cwd: directory,
      env: {
        PATH: process.env.PATH,
        STDIO_FEATURE_MODULE: featurePath,
        STDIO_PROJECT_ADDRESS: address,
        STDIO_FIXTURE_ADDRESS: address,
      },
    }, async (request) => {
      const response = await request("tools/call", {
        _meta: { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} },
        name: "bundle_probe",
      })
      ok("result" in response, JSON.stringify(response))
      deepStrictEqual(response.result.content, [{ type: "text", text: "bundled feature" }])
    }))
    deepStrictEqual(stderr, "")
    return directory
  }))
  yield* Effect.promise(() => rejects(access(directory), { code: "ENOENT" }))
})

const checkFailure = Effect.fnUntraced(function* (feature: URL, diagnostic: RegExp) {
  const result = yield* Effect.result(bundleStdioFeature(feature))
  ok(Result.isFailure(result))
  const { failure } = result
  ok(failure instanceof StdioBundleError)
  match(failure.message, diagnostic)
  yield* Effect.promise(() => rejects(access(failure.directory), { code: "ENOENT" }))
})

const scenario = process.argv[2]
if (scenario === "success") {
  await Effect.runPromise(success)
} else if (scenario === "failure") {
  await Effect.runPromise(Effect.scoped(checkFailure(
    new URL("./missing-feature.ts", import.meta.url), /ModuleNotFound resolving .*missing-feature\.ts/,
  )))
} else {
  ok(scenario === "duplicate")
  await Effect.runPromise(Effect.scoped(checkFailure(
    new URL("../../src/stdio/feature-entry.ts", import.meta.url), /Expected distinct entry outputs/,
  )))
}
