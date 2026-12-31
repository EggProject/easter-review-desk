import { mcpParseOptions, tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import type { ServerRequest } from "../../config/server.ts"
import { serverReader } from "../review-get/server.ts"
import { withdrawReview } from "./withdraw.ts"

const { input, error } = tools.review_withdraw
const inputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(input, { parseOptions: mcpParseOptions }))
const decodeError = Schema.decodeUnknownSync(error)

export function registerReviewWithdraw(server: McpServer, request: ServerRequest) {
  const read = serverReader(request)
  server.registerTool("review_withdraw", { inputSchema }, async (args) => {
    try {
      const { content } = await withdrawReview(read, args)
      return { content: [...content] }
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : String(cause)
      const { content, isError } = decodeError({ content: [{ type: "text", text }], isError: true })
      return { content: [...content], isError }
    }
  })
}
