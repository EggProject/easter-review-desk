import { config } from "../config.ts"
import text from "./SKILL.md" with { type: "text" }
import { ResourceNotFoundError } from "@modelcontextprotocol/server"
import type { McpServer } from "@modelcontextprotocol/server"

const uri = config.skillUri

export function register({ server }: McpServer) {
  server.registerCapabilities({ resources: {} })
  server.setRequestHandler("resources/list", () => ({ resources: [] }))
  server.setRequestHandler("resources/templates/list", () => ({ resourceTemplates: [] }))
  server.setRequestHandler("resources/read", ({ params }) => {
    if (params.uri !== uri) throw new ResourceNotFoundError(params.uri)
    return { contents: [{ uri, mimeType: "text/markdown", text }] }
  })
}
