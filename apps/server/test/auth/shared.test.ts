import { randomUUID } from "node:crypto"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { config } from "../../src/settings.ts"
import { openProcess } from "../runtime/process.ts"
import { client } from "./client.ts"

function tools(url: URL, token: string) {
  return (name: string, args: object) => Effect.promise(async () => {
    const version = config.mcp.protocolVersion
    const response = await fetch(new URL("/mcp", url), {
      method: "POST",
      headers: {
        authorization: "Bearer " + token, accept: "application/json, text/event-stream",
        "content-type": "application/json", "mcp-name": name,
        "mcp-method": "tools/call", "mcp-protocol-version": version,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
        name, arguments: args, _meta: {
          "io.modelcontextprotocol/protocolVersion": version,
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      } }),
    })
    expect(response.status).toBe(200)
    const result: unknown = await response.json()
    return result
  })
}

it.live("shares an opened session between users and separates new sessions", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const { url, credentials } = yield* openProcess(folder)
  const other = yield* client(folder, url, [])
  const first = tools(url, yield* Effect.promise(credentials.token))
  const second = tools(url, yield* Effect.promise(other.token))
  const session = Schema.decodeUnknownSync(Schema.Struct({
    result: Schema.Struct({ structuredContent: Schema.Struct({ session_id: Schema.NonEmptyString }) }),
  }))
  const shared = session(yield* first("session_open", {})).result.structuredContent
  const separate = session(yield* second("session_open", {})).result.structuredContent
  const review = {
    kind: "text", title: "Label", question: "Keep it?",
    before: { label: "Before", text: "OK" }, after: { label: "After", text: "Save" },
  }
  for (const [tool, args] of [["review_send", { review }], ["review_get", {}]] as const) {
    expect(yield* second(tool, args)).toMatchObject({
      result: { isError: true, structuredContent: { _tag: "SessionIdRequired" } },
    })
    expect(yield* second(tool, { ...args, session_id: randomUUID() })).toMatchObject({
      result: { isError: true, structuredContent: { _tag: "SessionNotFound" } },
    })
  }
  const sent = yield* second("review_send", { ...shared, review })
  const { id } = Schema.decodeUnknownSync(Schema.Struct({
    result: Schema.Struct({ structuredContent: Schema.Struct({ id: Schema.NonEmptyString }) }),
  }))(sent).result.structuredContent
  for (const call of [first, second]) {
    expect(yield* call("review_get", shared)).toMatchObject({ result: { structuredContent: { reviews: [{ id }] } } })
    expect(yield* call("review_get", separate)).toMatchObject({ result: { structuredContent: { reviews: [] } } })
  }
})))
