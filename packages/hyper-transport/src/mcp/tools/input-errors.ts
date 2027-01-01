import { ProtocolError, ProtocolErrorCode, type McpServer } from "@modelcontextprotocol/server"
import type { Schema } from "effect"

export function reportInvalidInput(
  server: McpServer, name: string, schema: ReturnType<typeof Schema.toStandardSchemaV1>,
) {
  // The SDK's tool handler turns its validation failures into call results.
  server.server.use("tools/call", async (request, context, next) => {
    if (request.params?.name === name) {
      const { issues } = await schema["~standard"].validate(request.params.arguments ?? {})
      if (issues !== undefined) {
        const path = issues[0]?.path?.map((segment) => String(typeof segment === "object" ? segment.key : segment)).join(".")
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Invalid ${name} argument: ${path || "arguments"}`)
      }
    }
    return next(request, context)
  })
}
