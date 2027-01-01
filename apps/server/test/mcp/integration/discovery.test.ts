import { config as transportSettings, config } from "../../../src/settings.ts"
import { connect } from "@easter-review-desk/test-fixtures/server/mcp/integration/http"
import { text } from "@easter-review-desk/hyper-transport/mcp/skill/SKILL"
import { fileInfo } from "@easter-review-desk/hyper-transport/mcp/media/transfers"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { tools, mcpParseOptions } from "@easter-review-desk/mcp-contract/mcp-contract"
import { expect, it } from "@effect/vitest"
import { randomUUID } from "node:crypto"
import { Effect, Schema } from "effect"
import { Sse } from "effect/encoding"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { openIdentity } from "@easter-review-desk/identity/identity"
import { openProcess } from "../../runtime/process.ts"
import { testDatabase } from "../../runtime/postgres.ts"
import { rows } from "../../tasks/database.ts"
import matrix from "../../../../../packages/contract/test/mcp/matrix.json" with { type: "json" }
import { body, extensions } from "@easter-review-desk/test-fixtures/server/mcp/integration/wire"

const uri = config.mcp.skillUri
const readSkill = Schema.decodeUnknownSync(Schema.Struct({
  contents: Schema.Tuple([Schema.Struct({ uri: Schema.String, mimeType: Schema.String, text: Schema.String })]),
}))
const readTools = Schema.decodeUnknownSync(Schema.Struct({
  tools: Schema.Array(Schema.Struct({
    name: Schema.String,
    description: Schema.optionalKey(Schema.String),
    inputSchema: Schema.Unknown,
    outputSchema: Schema.optionalKey(Schema.Unknown),
  })),
}))
const structuredOutputs = {
  review_send: Schema.Union([tools.review_send.result.fields.structuredContent, Schema.Struct({
    status: Schema.Literal("upload_required"), url: Schema.String, curl: Schema.String, expiresAt: Schema.String,
  })]),
  review_get: tools.review_get.result.fields.structuredContent,
  decisions_search: tools.decisions_search.result.fields.structuredContent,
  submissions_list: tools.submissions_list.result.fields.structuredContent,
}
const readLegacyTools = Schema.decodeUnknownSync(Schema.Struct({
  result: Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) }),
}))
const readLegacySkill = Schema.decodeUnknownSync(Schema.Struct({
  result: Schema.Struct({ contents: Schema.Tuple([Schema.Struct({ uri: Schema.String, text: Schema.String })]) }),
}))
const readLegacySession = Schema.decodeUnknownSync(Schema.Struct({
  result: Schema.Struct({ structuredContent: Schema.Struct({ session_id: Schema.NonEmptyString }) }),
}))
const readLegacySubmissions = Schema.decodeUnknownSync(Schema.Struct({
  result: Schema.Struct({ structuredContent: Schema.Struct({ submissions: Schema.Array(Schema.Unknown) }) }),
}))

async function readLegacyMessage(response: Response) {
  expect(response.status).toBe(200)
  expect(response.headers.get("content-type")).toContain("text/event-stream")
  const body = await response.text()
  const messages: unknown[] = []
  const parser = Sse.makeParser((event) => {
    if (event._tag === "Event") messages.push(JSON.parse(event.data))
  })
  parser.feed(body)
  expect(messages).toHaveLength(1)
  return messages[0]
}

it.live("discovers session_open, the eight public tools, their schemas, Tasks and the English skill on the product entry", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { url, credentials } = yield* openProcess(folder)
    yield* Effect.promise(() => connect({ protocolVersion: config.mcp.protocolVersion, origin: url.origin, token: credentials.token }, "discovery", async (rpc) => {
      const discovery = body(await rpc("server/discover"))
      expect(discovery).toHaveProperty("capabilities.extensions", extensions)
      expect(discovery).toHaveProperty("instructions", expect.stringContaining(uri))
      const { contents: [resource] } = readSkill(body(await rpc("resources/read", { uri })))
      expect(resource.uri).toBe(uri)
      expect(resource.mimeType).toBe("text/markdown")
      expect(resource.text).toBe(text)

      const listed = readTools(body(await rpc("tools/list"))).tools
      expect(listed.map(({ name }) => name).toSorted()).toStrictEqual(["session_open", ...Object.keys(matrix.tools)].toSorted())
      for (const [name, definition] of Object.entries(tools)) {
        const actual = listed.find((tool) => tool.name === name)
        const session_id = Schema.optionalKey(Schema.String)
        const schema = name === "review_send" ? Schema.Union([
          Schema.Struct({ session_id, file: fileInfo(transportSettings.mcp) }), Schema.Struct({ session_id, review: tools.review_send.input }),
        ]) : name === "review_get" ? Schema.Struct({ ...tools.review_get.input.fields, session_id }) : definition.input
        const input = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(schema, {
          parseOptions: mcpParseOptions,
        }))
        expect(actual?.inputSchema, name).toStrictEqual({
          type: "object", ...input["~standard"].jsonSchema.input({ target: "draft-2020-12" }),
        })
      }
      const expectedOutputs = Object.entries(structuredOutputs).map(([name, schema]) => [
        name, {
          type: "object",
          ...Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(schema, {
            parseOptions: mcpParseOptions,
          }))["~standard"].jsonSchema.output({ target: "draft-2020-12" }),
        },
      ])
      expect(Object.fromEntries(listed.filter((tool) => tool.outputSchema !== undefined)
        .map(({ name, outputSchema }) => [name, outputSchema]))).toStrictEqual(Object.fromEntries(expectedOutputs))
      const description = listed.find(({ name }) => name === "review_send")?.description
      expect(description).toMatch(/readable local file path.*5 MB \(5,000,000 bytes\).*one ZIP.*multiple files.*HTML mockups and prototypes always use a ZIP.*archive-relative paths/)
    }))
  })))

it.live("connects statelessly on MCP 2025-06-18 and runs an authorized tool on the product entry", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { url, credentials } = yield* openProcess(folder)
    const token = yield* Effect.promise(credentials.token)
    const version = config.mcp.legacyProtocolVersion
    const post = (message: Record<string, unknown>) => Effect.promise(() => fetch(new URL("/mcp", url), {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json, text/event-stream",
        authorization: "Bearer " + token,
        ...(message.method === "initialize" ? {} : { "mcp-protocol-version": version }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", ...message }),
    }))
    const handshake = yield* post({
      id: 1, method: "initialize",
      params: { protocolVersion: version, capabilities: {}, clientInfo: { name: "codex", version: "0.179.0" } },
    })
    expect(handshake.headers.has("mcp-session-id")).toBe(false)
    const initialized = yield* Effect.promise(() => readLegacyMessage(handshake))
    expect(initialized).toMatchObject({
      jsonrpc: "2.0", id: 1, result: { protocolVersion: version, capabilities: { tools: {}, resources: {} } },
    })
    const notification = yield* post({ method: "notifications/initialized" })
    expect(notification.status).toBe(202)
    expect(yield* Effect.promise(() => notification.text())).toBe("")
    const rpc = (id: number, method: string, params: object = {}) => Effect.gen(function* () {
      const response = yield* post({ id, method, params })
      return yield* Effect.promise(() => readLegacyMessage(response))
    })
    const listed = readLegacyTools(yield* rpc(2, "tools/list"))
    expect(listed.result.tools.map(({ name }) => name).sort()).toStrictEqual(["session_open", ...Object.keys(matrix.tools)].sort())
    const skill = readLegacySkill(yield* rpc(3, "resources/read", { uri }))
    expect(skill.result.contents[0]).toMatchObject({ uri, text })
    const opened = readLegacySession(yield* rpc(4, "tools/call", { name: "session_open", arguments: {} }))
    const listedSubmissions = readLegacySubmissions(yield* rpc(5, "tools/call", {
      name: "submissions_list", arguments: { session_id: opened.result.structuredContent.session_id },
    }))
    expect(listedSubmissions.result.structuredContent.submissions).toStrictEqual([])
  })))

it.live("denies another resource and a missing scope before an MCP tool runs", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { url } = yield* openProcess(folder)
    const issuer = url.origin + "/api/auth"
    const resource = new URL("/mcp", url).href
    const tokens = yield* Effect.scoped(Effect.gen(function* () {
      const { auth } = yield* openIdentity({ dataFolder: folder, database: testDatabase(folder) }, url, config)
      const sign = (aud: string, scope: string) => Effect.promise(async () => (await auth.api.signJWT({
        body: { payload: { iss: issuer, aud, scope, azp: randomUUID(), sub: randomUUID() } },
      })).token)
      return { wrongResource: yield* sign(url.origin, config.mcp.scope), missingScope: yield* sign(resource, "offline_access") }
    }))
    const call = (bearer: string, version: string) => Effect.promise(() => fetch(new URL("/mcp", url), {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json, text/event-stream",
        authorization: "Bearer " + bearer, "mcp-method": "tools/call", "mcp-name": "session_open",
        "mcp-protocol-version": version,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
        name: "session_open", arguments: {}, _meta: {
          [PROTOCOL_VERSION_META_KEY]: version, [CLIENT_CAPABILITIES_META_KEY]: {},
        },
      } }),
    }))
    for (const version of [config.mcp.protocolVersion, config.mcp.legacyProtocolVersion]) {
      for (const [bearer, status] of [[tokens.wrongResource, 401], [tokens.missingScope, 403]] as const) {
        const response = yield* call(bearer, version)
        expect(response.status, `${version} ${String(status)}`).toBe(status)
        expect(response.headers.get("www-authenticate")).toBeTruthy()
        expect(yield* Effect.promise(() => response.text())).toContain("\"jsonrpc\"")
      }
    }
    expect(yield* Effect.promise(() => rows(folder, "SELECT id FROM session"))).toStrictEqual([])
  })))
