import { fixtureAddress } from "../../src/config.ts"
import { deepStrictEqual, ok, rejects } from "node:assert/strict"
import { access, cp } from "node:fs/promises"
import { extname, isAbsolute, join, relative, sep } from "node:path"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/client"
import { Effect } from "effect"

const success = Effect.gen(function* () {
  const directory = yield* Effect.scoped(Effect.gen(function* () {
    const directory = yield* tempFolder
    const source = new URL("../../../../apps/mcp/dist/integration/probe/", import.meta.url)
    yield* Effect.promise(() => cp(source, directory, { recursive: true }))
    const entryPath = join(directory, yield* Effect.promise(() => Bun.file(new URL("entry.txt", source)).text()))
    const featurePath = join(directory, yield* Effect.promise(() => Bun.file(new URL("feature.txt", source)).text()))
    for (const path of [entryPath, featurePath]) {
      const output = relative(directory, path)
      ok(extname(output) === ".js" && !isAbsolute(output) && !output.startsWith(`..${sep}`),
        `Expected a JavaScript bundle inside ${directory}: ${path}`)
    }
    const address = fixtureAddress
    const { stderr } = yield* Effect.promise(() => runWireProcess({
      command: process.execPath,
      args: [entryPath, "--server", address],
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

await Effect.runPromise(success)
