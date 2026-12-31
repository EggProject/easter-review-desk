import { deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { ReviewSendResult } from "@easter-review-desk/mcp-contract/review-send"
import { ReviewGetResult } from "@easter-review-desk/mcp-contract/review-get"
import { mcpParseOptions } from "@easter-review-desk/mcp-contract/mcp-contract"
import { expect } from "@playwright/test"
import { Schema, Struct } from "effect"
import { pair } from "@easter-review-desk/test-fixtures/server/mcp/tools/review-send/samples"
import { body } from "@easter-review-desk/test-fixtures/server/mcp/integration/wire"
import { client } from "../assembled-mcp/client.ts"
import { sha256 } from "@easter-review-desk/test-fixtures/browser/app-routes/api"

const decodeGet = Schema.decodeUnknownSync(ReviewGetResult, mcpParseOptions)

export async function send(origin: string, folder: string, store: string) {
  const { input, files } = await pair(folder)
  const connect = client(store, origin)
  let session = ""
  let result: unknown
  await connect("writer", async (rpc, id) => {
    session = id
    result = body(await rpc("tools/call", { name: "review_send", arguments: input }))
  })
  const { id, round, delivery, warnings } = Schema.decodeUnknownSync(ReviewSendResult)(result).structuredContent
  expect({ round, delivery, warnings }).toEqual({ round: 1, delivery: "neither", warnings: ["No browser reported the notification outcome."] })
  expect(id).not.toBe("")
  const hashes = input.sides.map(({ shots }) => {
    const largest = [...shots].sort((a, b) => b.width - a.width)[0]
    const file = files.find(({ name }) => name === largest?.src)
    if (file === undefined) throw new Error("The original upload has no preview image")
    return sha256(file.bytes)
  })
  const saved = { id, title: input.title, hashes }
  const readAfterRestart = () => connect("reader", async (rpc) => {
    const response = await deskFetch(new URL("/api/reviews/" + encodeURIComponent(id), origin))
    const review = Schema.decodeUnknownSync(SnapshotResponse)(await response.json())
    expect(review).toMatchObject({ id, title: saved.title, kind: "before-after" })
    if (review.kind !== "before-after") throw new Error("Missing sides")
    const observed = await Promise.all(review.sides.flatMap(({ shots }) => [...shots]
      .sort((a, b) => b.width - a.width).slice(0, 1)
      .map(async ({ src }) => sha256(new Uint8Array(await (await deskFetch(new URL(src, origin))).arrayBuffer())))))
    expect(observed).toEqual(hashes)
    async function get(args: Record<string, string>) {
      const result = body(await rpc("tools/call", { name: "review_get", arguments: args }))
      const complete = Schema.decodeUnknownSync(Schema.StructWithRest(Schema.Struct({
        resultType: Schema.Literal("complete"),
      }), [Schema.Record(Schema.String, Schema.Unknown)]))(result)
      return decodeGet(Struct.omit(complete, ["_meta", "resultType"])).structuredContent
    }
    expect(await get({})).toStrictEqual({ reviews: [{ id, status: "waiting-user" }] })
    expect(await get({ review_id: id })).toStrictEqual({ status: "waiting-user", comments: [] })
  }, session)
  return { saved, readAfterRestart }
}
