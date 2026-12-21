import { basename, isAbsolute } from "node:path"
import { readFile } from "node:fs/promises"
import { CLIENT_CAPABILITIES_META_KEY, CLIENT_INFO_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Predicate, Schema } from "effect"
import { config } from "../../../src/config.ts"
import { body, extensions, type Rpc } from "./wire.ts"

interface Connection {
  origin: string
  token: () => Promise<string>
  sessionId?: string
}

export async function connect(desk: Connection, name: string, run: (rpc: Rpc, sessionId: string) => Promise<void>) {
  let index = 0
  const version = config.mcp.protocolVersion
  const token = await desk.token()
  const send: Rpc = async (method, params = {}, capable = true) => {
    const id = ++index
    const key = Predicate.hasProperty(params, "name") ? params.name : Predicate.hasProperty(params, "uri") ? params.uri : Predicate.hasProperty(params, "taskId") ? params.taskId : undefined
    const response = await fetch(desk.origin + "/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json, text/event-stream",
        authorization: "Bearer " + token, "mcp-method": method, "mcp-protocol-version": version,
        ...(typeof key === "string" ? { "mcp-name": key } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params: { ...params, _meta: {
        [PROTOCOL_VERSION_META_KEY]: version,
        [CLIENT_CAPABILITIES_META_KEY]: capable ? { extensions } : {},
        [CLIENT_INFO_META_KEY]: { name, version: "1.0.0" },
      } } }),
    })
    const raw: unknown = await response.json()
    if (!Predicate.hasProperty(raw, "id") || raw.id !== id) throw new Error(JSON.stringify(raw))
    return { raw, id }
  }
  const session = desk.sessionId ? { session_id: desk.sessionId } : Schema.decodeUnknownSync(Schema.Struct({
    structuredContent: Schema.Struct({ session_id: Schema.NonEmptyString }),
  }))(body(await send("tools/call", { name: "session_open", arguments: {} }))).structuredContent
  await run(async (method, params, capable) => {
    if (method !== "tools/call" || !Predicate.hasProperty(params, "name") || !Predicate.hasProperty(params, "arguments")
      || !Schema.is(Schema.Record(Schema.String, Schema.Unknown))(params.arguments)) return send(method, params, capable)
    const args = params.arguments
    if (params.name === "review_get") return send(method, { ...params, arguments: { ...session, ...args } }, capable)
    if (params.name !== "review_send") return send(method, params, capable)
    let review = args
    if (typeof args.upload === "string" && isAbsolute(args.upload)) {
      const bytes = await readFile(args.upload)
      const file = { name: basename(args.upload), type: "application/zip", size: bytes.length }
      const issued = body(await send(method, { name: params.name, arguments: { ...session, file } }))
      const { url } = Schema.decodeUnknownSync(Schema.Struct({
        structuredContent: Schema.Struct({ url: Schema.String }),
      }))(issued).structuredContent
      const uploaded = await fetch(url, { method: "PUT", headers: { "content-type": file.type }, body: bytes })
      const ref = Schema.decodeUnknownSync(Schema.Struct({ upload: Schema.NonEmptyString }))(await uploaded.json())
      review = { ...args, ...ref }
    }
    return send(method, { name: params.name, arguments: { ...session, review } }, capable)
  }, session.session_id)
}
