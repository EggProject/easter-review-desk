import { mcpParseOptions, tools } from "@easter-review-desk-mcp/contract/mcp/tools"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import { reviewChangeRequest } from "../review-annotate/server.ts"
import { withdrawReview } from "./withdraw.ts"

const { input, error } = tools.review_withdraw
const inputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(input, { parseOptions: mcpParseOptions }))
const decodeError = Schema.decodeUnknownSync(error)

export function registerReviewWithdraw(server: McpServer) {
  const request = reviewChangeRequest()
  server.registerTool("review_withdraw", { inputSchema }, async (args) => {
    try {
      const { content } = await withdrawReview(request, args)
      return { content: [...content] }
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : String(cause)
      const { content, isError } = decodeError({ content: [{ type: "text", text }], isError: true })
      return { content: [...content], isError }
    }
  })
}
