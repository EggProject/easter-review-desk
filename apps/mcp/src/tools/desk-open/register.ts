import { mcpParseOptions, tools } from "@easter-review-desk-mcp/contract/mcp/tools"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import { configureServer } from "../../config/server.ts"
import { windowError, type WindowOptions } from "../../window/control/protocol.ts"
import { reportInvalidInput } from "../input-errors.ts"
import { deskOpen, redirectPath } from "./open.ts"

const inputSchema = Schema.toStandardJSONSchemaV1(
  Schema.toStandardSchemaV1(tools.desk_open.input, { parseOptions: mcpParseOptions }),
)

export function registerDeskOpen(
  server: McpServer,
  options: WindowOptions,
  request = configureServer(["--server", options.address],
    (address, init) => fetch(new URL(redirectPath, address), { ...init, redirect: "error" })),
) {
  reportInvalidInput(server, "desk_open", inputSchema)
  server.registerTool("desk_open", { inputSchema }, async (input) => {
    const address = URL.parse(options.address)
    const reply = address && ["http:", "https:"].includes(address.protocol)
      ? await deskOpen(options, input, request)
      : windowError("ServerAddressInvalid: A szerver címe érvénytelen.")
    return { ...reply, content: [...reply.content] }
  })
}
