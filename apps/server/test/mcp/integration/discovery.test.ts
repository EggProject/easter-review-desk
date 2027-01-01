import { config as transportSettings, config } from "../../../src/settings.ts"
import { connect } from "@easter-review-desk/test-fixtures/server/mcp/integration/http"
import { text } from "@easter-review-desk/hyper-transport/mcp/skill/SKILL"
import { fileInfo } from "@easter-review-desk/hyper-transport/mcp/media/transfers"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { tools, mcpParseOptions } from "@easter-review-desk/mcp-contract/mcp-contract"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { openProcess } from "../../runtime/process.ts"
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
