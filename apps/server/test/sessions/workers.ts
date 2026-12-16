import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { bundleStdioFeature } from "@easter-review-desk-mcp/test-kit/stdio/bundle-feature"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { Effect } from "effect"

const feature = new URL("../../../mcp/src/session/register.ts", import.meta.url)

export const openWorkers = Effect.gen(function* () {
  const { entryPath, featurePath } = yield* bundleStdioFeature(feature)
  const workers = yield* Effect.forEach(["worker-22", "worker-27"] as const, (id) =>
    Effect.map(tempFolder, (cwd) => ({ id, cwd })))
  return {
    workers,
    announceWorker: (server: URL, id: string, cwd: string) => announceWorker(entryPath, featurePath, server, id, cwd),
  }
})

async function announceWorker(entryPath: string, featurePath: string, server: URL, id: string, cwd: string) {
  const { stderr } = await runWireProcess({
    command: "bun",
    args: ["run", entryPath, "--server", server.origin],
    cwd,
    env: {
      PATH: process.env.PATH,
      CLAUDE_CODE_SESSION_ID: id,
      STDIO_FEATURE_MODULE: featurePath,
      STDIO_PROJECT_ADDRESS: server.origin,
      STDIO_FIXTURE_ADDRESS: server.href,
    },
  }, async (request) => {
    const response = await request("server/discover", {
      _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} },
    })
    if (!("result" in response)) throw new Error(JSON.stringify(response))
  })
  if (stderr) throw new Error(stderr)
}
