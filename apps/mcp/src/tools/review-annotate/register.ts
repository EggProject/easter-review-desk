import { mcpParseOptions, tools } from "@easter-review-desk-mcp/contract/mcp/tools"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import { annotateReview } from "./annotate.ts"
import { reviewChangeRequest } from "./server.ts"

const { input, error } = tools.review_annotate
const inputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(input, { parseOptions: mcpParseOptions }))
const decodeError = Schema.decodeUnknownSync(error)

export function registerReviewAnnotate(server: McpServer) {
  const request = reviewChangeRequest()
  server.registerTool("review_annotate", { inputSchema }, async (args) => {
    try {
      const { content } = await annotateReview(request, args)
      return { content: [...content] }
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : String(cause)
      const { content, isError } = decodeError({ content: [{ type: "text", text }], isError: true })
      return { content: [...content], isError }
    }
  })
}
