import { fileURLToPath } from "node:url"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { Effect } from "effect"

const root = new URL("../../../../", import.meta.url)
const entry = fileURLToPath(new URL("packages/test-kit/src/stdio/feature-entry.ts", root))
const feature = new URL("apps/mcp/src/session/register.ts", root).href

export const openWorkers = Effect.forEach(["worker-22", "worker-27"] as const, (id) =>
  Effect.map(tempFolder, (cwd) => ({ id, cwd })))

export async function announceWorker(server: URL, id: string, cwd: string) {
  const { stderr } = await runWireProcess({
    command: "bun",
    args: [entry, "--server", server.origin],
    cwd,
    env: {
      PATH: process.env.PATH,
      CLAUDE_CODE_SESSION_ID: id,
      STDIO_FEATURE_MODULE: feature,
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
