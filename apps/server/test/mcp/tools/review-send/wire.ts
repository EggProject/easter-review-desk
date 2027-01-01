import { basename } from "node:path"
import { readFile } from "node:fs/promises"
import { mediaFixture, type Wire } from "../handler.ts"
import { registerReviewSend } from "@easter-review-desk/hyper-transport/mcp/tools/review-send/register"
export type { Wire } from "../handler.ts"
import { config } from "../../../../src/settings.ts"
import { ReviewSendResult } from "@easter-review-desk/mcp-contract/review-send"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Schema, Struct } from "effect"

const metadata = { [PROTOCOL_VERSION_META_KEY]: config.mcp.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} }
export const sessionId = "worker-send"

export async function withSendWire(
  address: string, run: (wire: Wire) => Promise<void>, fixtureAddress = address,
) {
  await mediaFixture(fixtureAddress, (server, request) => { registerReviewSend(server, address, request) }, address, run)
}

async function invoke(wire: Wire, args: object) {
  const response = await wire("tools/call", { _meta: metadata, name: "review_send", arguments: { session_id: sessionId, ...args } })
  if (!("result" in response)) throw new Error(JSON.stringify(response))
  if (response.result.resultType !== "complete") throw new Error(JSON.stringify(response))
  return Struct.omit(response.result, ["_meta", "resultType"])
}

export async function callSend(wire: Wire, input: Readonly<Record<string, unknown>>) {
  const path = input.upload
  if (typeof path !== "string") return invoke(wire, { review: input })
  const bytes = await readFile(path).catch((cause: unknown) => new Error(String(cause)))
  if (bytes instanceof Error) return { content: [{ type: "text", text: bytes.message }], isError: true }
  const file = { name: basename(path), type: Bun.file(path).type, size: bytes.length }
  const ticket = await invoke(wire, { file })
  if (ticket.isError) return ticket
  const { url } = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))(ticket.structuredContent)
  const uploaded = await fetch(url, { method: "PUT", headers: { "content-type": file.type }, body: bytes })
  const ref = Schema.decodeUnknownSync(Schema.Struct({ upload: Schema.NonEmptyString }))(await uploaded.json())
  return invoke(wire, { review: { ...input, ...ref } })
}

export async function listTools(wire: Wire) {
  const response = await wire("tools/list", { _meta: metadata })
  if (!("result" in response)) throw new Error(JSON.stringify(response))
  return response.result
}

export const decodeSend = Schema.decodeUnknownSync(ReviewSendResult)
