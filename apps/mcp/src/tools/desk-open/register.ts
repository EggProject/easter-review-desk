import { mcpParseOptions, tools } from "@easter-review-desk-mcp/contract/mcp/tools"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import type { ServerRequest } from "../../config/server.ts"
import type { WindowOptions } from "../../window/control/protocol.ts"
import { reportInvalidInput } from "../input-errors.ts"
import { deskOpen } from "./open.ts"

const inputSchema = Schema.toStandardJSONSchemaV1(
  Schema.toStandardSchemaV1(tools.desk_open.input, { parseOptions: mcpParseOptions }),
)

export function registerDeskOpen(server: McpServer, options: WindowOptions, request?: ServerRequest) {
  reportInvalidInput(server, "desk_open", inputSchema)
  server.registerTool("desk_open", { inputSchema }, async (input) => {
    const reply = await deskOpen(options, input, request)
    return { ...reply, content: [...reply.content] }
  })
}
