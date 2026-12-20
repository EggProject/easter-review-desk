import { config } from "../../../src/config.ts"
import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { fileURLToPath } from "node:url"
import { ReviewGetResult } from "@easter-review-desk-mcp/contract/mcp/review-get"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/tools"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { expect } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Effect, Schema } from "effect"
import { stdioProjectAddress } from "../../stdio/project-address.ts"

const entry = new URL("../../../dist/integration/worker/packages/test-kit/src/stdio/feature-entry.js", import.meta.url)
const _meta = { [PROTOCOL_VERSION_META_KEY]: config.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} }
const decode = Schema.decodeUnknownSync(ReviewGetResult, mcpParseOptions)

export function decodeResult(body: unknown) {
  try {
    return decode(body)
  } catch (cause) {
    throw new Error(`Invalid review_get success result: ${JSON.stringify(body)}`, { cause })
  }
}

type RequestWire = Parameters<Parameters<typeof runWireProcess>[1]>[0]
type Call = (args?: Record<string, unknown>) => Promise<unknown>

export const withWire = (
  address: string, folder: string, sessionId: string | undefined,
  use: (call: Call, request: RequestWire) => Promise<void>,
) => Effect.promise(async () => {
  const { stderr } = await runWireProcess({
    command: kit.stdio.runner,
    args: ["run", fileURLToPath(entry), "--server", stdioProjectAddress],
    cwd: import.meta.dirname,
    env: {
      PATH: process.env.PATH,
      TMPDIR: folder,
      CLAUDE_CODE_SESSION_ID: sessionId,
      STDIO_FEATURE_MODULE: new URL("../../../dist/integration/worker/apps/mcp/test/tools/review-get/feature.js", import.meta.url).href,
      STDIO_PROJECT_ADDRESS: stdioProjectAddress,
      STDIO_FIXTURE_ADDRESS: address,
    },
  }, async (request) => use(async (args = {}) => {
    const response = await request("tools/call", { _meta, name: "review_get", arguments: args })
    if (!("result" in response)) throw new Error(JSON.stringify(response))
    const { _meta: metadata, resultType, ...body } = response.result
    expect(resultType).toBe("complete")
    expect(metadata).toMatchObject({ "io.modelcontextprotocol/serverInfo": { name: "review-desk" } })
    return body
  }, request))
  expect(stderr).toBe("")
})

export const listTools = (request: RequestWire) => request("tools/list", { _meta })
