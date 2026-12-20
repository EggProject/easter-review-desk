import { config } from "../../../src/config.ts"
import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { fileURLToPath } from "node:url"
import { ReviewSendResult } from "@easter-review-desk-mcp/contract/mcp/review-send"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Schema, Struct } from "effect"

const repo = fileURLToPath(new URL("../../../../../", import.meta.url))
const bundle = new URL("../../../dist/integration/worker/", import.meta.url)
const entry = fileURLToPath(new URL("packages/test-kit/src/stdio/feature-entry.js", bundle))
const feature = fileURLToPath(new URL("apps/mcp/test/tools/review-send/feature.js", bundle))

const metadata = { [PROTOCOL_VERSION_META_KEY]: config.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} }
export const sessionId = "worker-send"

export type Wire = Parameters<Parameters<typeof runWireProcess>[1]>[0]

export async function withSendWire(
  address: string, run: (wire: Wire) => Promise<void>, fixtureAddress = address,
) {
  const { stderr } = await runWireProcess({
    command: kit.stdio.runner, cwd: repo, args: [entry, "--server", address],
    env: {
      PATH: process.env.PATH, DISPLAY: process.env.DISPLAY, XAUTHORITY: process.env.XAUTHORITY,
      CLAUDE_CODE_SESSION_ID: sessionId, STDIO_PROJECT_ADDRESS: address, STDIO_FIXTURE_ADDRESS: fixtureAddress,
      STDIO_FEATURE_MODULE: feature,
    },
  }, run)
  if (stderr !== "") throw new Error(stderr)
}

export async function callSend(wire: Wire, input: Readonly<Record<string, unknown>>) {
  const response = await wire("tools/call", { _meta: metadata, name: "review_send", arguments: input })
  if (!("result" in response)) throw new Error(JSON.stringify(response))
  if (response.result.resultType !== "complete") throw new Error(JSON.stringify(response))
  return Struct.omit(response.result, ["_meta", "resultType"])
}

export async function listTools(wire: Wire) {
  const response = await wire("tools/list", { _meta: metadata })
  if (!("result" in response)) throw new Error(JSON.stringify(response))
  return response.result
}

export const decodeSend = Schema.decodeUnknownSync(ReviewSendResult)
