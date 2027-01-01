import { mediaFixture, type Wire } from "../handler.ts"
import { registerReviewGet } from "@easter-review-desk/hyper-transport/mcp/tools/review-get/register"
import { config } from "../../../../src/settings.ts"
import { ReviewGetResult } from "@easter-review-desk/mcp-contract/review-get"
import { mcpParseOptions } from "@easter-review-desk/mcp-contract/mcp-contract"
import { expect } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Effect, Schema } from "effect"
import { projectAddress } from "../project.ts"

const _meta = { [PROTOCOL_VERSION_META_KEY]: config.mcp.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} }
const decode = Schema.decodeUnknownSync(ReviewGetResult, mcpParseOptions)

export function decodeResult(body: unknown) {
  try {
    return decode(body)
  } catch (cause) {
    throw new Error(`Invalid review_get success result: ${JSON.stringify(body)}`, { cause })
  }
}

type RequestWire = Wire
type Call = (args?: Record<string, unknown>) => Promise<unknown>

export const withWire = (
  address: string, _folder: string, sessionId: string | undefined,
  use: (call: Call, request: RequestWire) => Promise<void>,
) => Effect.promise(async () => {
  await mediaFixture(address, registerReviewGet, projectAddress, async (request) => use(async (args = {}) => {
    const response = await request("tools/call", { _meta, name: "review_get", arguments: { session_id: sessionId, ...args } })
    if (!("result" in response)) throw new Error(JSON.stringify(response))
    const { _meta: metadata, resultType, ...body } = response.result
    expect(resultType).toBe("complete")
    expect(metadata).toMatchObject({ "io.modelcontextprotocol/serverInfo": { name: "review-desk" } })
    return body
  }, request))
})

export const listTools = (request: RequestWire) => request("tools/list", { _meta })
