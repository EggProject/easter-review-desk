import { mcpParseOptions, tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import type { ServerRequest } from "../../config/server.ts"
import { readReviewGet } from "./read.ts"
import { serverReader } from "./server.ts"

import { requireSession, sessionError } from "../../session/register.ts"

const { input, result, error } = tools.review_get
const inputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(Schema.Struct({ ...input.fields, session_id: Schema.optionalKey(Schema.String) }), { parseOptions: mcpParseOptions }))
const outputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(result.fields.structuredContent, {
  parseOptions: mcpParseOptions,
}))
const decodeError = Schema.decodeUnknownSync(error)

export function registerReviewGet(server: McpServer, request: ServerRequest) {
  const read = serverReader(request)
  server.registerTool("review_get", { inputSchema, outputSchema }, async (args) => {
    try {
      const sessionId = args.review_id === undefined ? await requireSession(request, args.session_id) : undefined
      const { content, structuredContent } = await readReviewGet(read, sessionId, args)
      return { content: [...content], structuredContent }
    } catch (cause) {
      const failure = sessionError(cause)
      if (failure) return failure
      const text = cause instanceof Error ? cause.message : String(cause)
      const { content, isError } = decodeError({ content: [{ type: "text", text }], isError: true })
      return { content: [...content], isError }
    }
  })
}
