import { config } from "../../src/config.ts"
import { createHash } from "node:crypto"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { tools, mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/tools"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { openProcess } from "../../../server/test/runtime/process.ts"
import matrix from "../../../../packages/contract/test/mcp/matrix.json" with { type: "json" }
import { body, extensions, withMcp } from "./wire.ts"

const uri = config.skillUri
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
  review_send: tools.review_send.result.fields.structuredContent,
  review_get: tools.review_get.result.fields.structuredContent,
  decisions_search: tools.decisions_search.result.fields.structuredContent,
  submissions_list: tools.submissions_list.result.fields.structuredContent,
}

it.live("discovers the eight public tools, their schemas, Tasks and the English skill on the product entry", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { url } = yield* openProcess(folder)
    yield* Effect.promise(() => withMcp(url.href, folder, "discovery", async (rpc) => {
      const discovery = body(await rpc("server/discover"))
      expect(discovery).toHaveProperty("capabilities.extensions", extensions)
      expect(discovery).toHaveProperty("instructions", expect.stringContaining(uri))
      const { contents: [resource] } = readSkill(body(await rpc("resources/read", { uri })))
      expect(resource.uri).toBe(uri)
      expect(resource.mimeType).toBe("text/markdown")
      expect(Buffer.byteLength(resource.text)).toBe(5286)
      expect(createHash("sha256").update(resource.text).digest("hex")).toBe(
        "4b35fe2b41c9769bf5b4a0445acbf8b3b06cfe7b8b148f92bdbfa7cc584d47f2",
      )

      const listed = readTools(body(await rpc("tools/list"))).tools
      expect(listed.map(({ name }) => name).toSorted()).toStrictEqual(Object.keys(matrix.tools).toSorted())
      for (const [name, definition] of Object.entries(tools)) {
        const actual = listed.find((tool) => tool.name === name)
        const input = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(definition.input, {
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
