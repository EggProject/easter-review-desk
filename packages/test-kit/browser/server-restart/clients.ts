import { fileURLToPath } from "node:url"
import { ReviewGetResult } from "@easter-review-desk-mcp/contract/mcp/review-get"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/tools"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/client"
import { expect } from "@playwright/test"
import { Schema, Struct } from "effect"
import { pair } from "../../../../apps/mcp/test/tools/review-send/samples.ts"
import { sessionId } from "../../../../apps/mcp/test/tools/review-send/wire.ts"
import { sha256 } from "../app-routes/api.ts"
import { sendChrome, sendReview } from "../review-send/desk.ts"

const entry = new URL("../../src/stdio/feature-entry.ts", import.meta.url)
const feature = new URL("./get-feature.ts", import.meta.url)
const decodeGet = Schema.decodeUnknownSync(ReviewGetResult, mcpParseOptions)
const _meta = { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} }

export async function send(origin: string, profile: string) {
  const { input, files } = await pair(profile)
  const { id, round, delivery, warnings } = await sendReview(origin, profile, await sendChrome(profile), input)
  expect({ round, delivery, warnings }).toEqual({ round: 1, delivery: "opened", warnings: [] })
  expect(id).not.toBe("")
  const hashes = input.sides.map(({ shots }) => {
    const largest = [...shots].sort((a, b) => b.width - a.width)[0]
    const file = files.find(({ name }) => name === largest?.src)
    if (file === undefined) throw new Error("The original upload has no preview image")
    return sha256(file.bytes)
  })
  return { id, title: input.title, hashes }
}

export async function readAfterRestart(origin: string, saved: Awaited<ReturnType<typeof send>>) {
  const { stderr } = await runWireProcess({
    command: "bun", cwd: import.meta.dirname, args: [fileURLToPath(entry), "--server", origin],
    env: {
      PATH: process.env.PATH,
      CLAUDE_CODE_SESSION_ID: sessionId,
      STDIO_PROJECT_ADDRESS: origin,
      STDIO_FIXTURE_ADDRESS: origin,
      STDIO_FEATURE_MODULE: feature.href,
      RESTART_EXPECTED: JSON.stringify(saved),
    },
  }, async (request) => {
    async function get(args: Record<string, string>) {
      const response = await request("tools/call", { _meta, name: "review_get", arguments: args })
      if (!("result" in response) || response.result.resultType !== "complete") {
        throw new Error(JSON.stringify(response))
      }
      return decodeGet(Struct.omit(response.result, ["_meta", "resultType"])).structuredContent
    }
    expect(await get({})).toStrictEqual({ reviews: [{ id: saved.id, status: "waiting-user" }] })
    expect(await get({ review_id: saved.id })).toStrictEqual({ status: "waiting-user", comments: [] })
  })
  expect(stderr).toBe("")
}
