import type { McpServer } from "@modelcontextprotocol/server"
import { DecisionsSearchInput, DecisionsSearchResult } from "@easter-review-desk-mcp/contract/mcp/decisions-search"
import type { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/wire-values"
import { Schema } from "effect"
import type { ServerRequest } from "../../config/server.ts"
import { queryDecisions } from "./query.ts"

const payload = DecisionsSearchResult.fields.structuredContent
const inputSchema = Schema.toStandardJSONSchemaV1(
  Schema.toStandardSchemaV1(DecisionsSearchInput, { parseOptions: mcpParseOptions }),
)
const outputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(payload))
const decodePayload = Schema.decodeUnknownSync(Schema.fromJsonString(payload), mcpParseOptions)

export function registerDecisionsSearch(server: McpServer, request: ServerRequest) {
  server.registerTool("decisions_search", { inputSchema, outputSchema }, async (input) => {
    const response = await queryDecisions(input, request)
    if (!(response instanceof Response)) return { ...response, content: [...response.content] }
    if (!response.ok) {
      await response.body?.cancel()
      return {
        isError: true,
        content: [{ type: "text", text: `DecisionQueryFailed: A döntések lekérdezése sikertelen (HTTP ${String(response.status)}).` }],
      } satisfies ToolError
    }
    return { content: [], structuredContent: decodePayload(await response.text()) } satisfies DecisionsSearchResult
  })
}
