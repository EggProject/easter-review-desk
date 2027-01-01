import { text } from "./SKILL.ts"
import { ResourceNotFoundError } from "@modelcontextprotocol/server"
import type { McpServer } from "@modelcontextprotocol/server"

export function register({ server }: McpServer, uri: string) {
  server.registerCapabilities({ resources: {} })
  server.setRequestHandler("resources/list", () => ({ resources: [] }))
  server.setRequestHandler("resources/templates/list", () => ({ resourceTemplates: [] }))
  server.setRequestHandler("resources/read", ({ params }) => {
    if (params.uri !== uri) throw new ResourceNotFoundError(params.uri)
    return { contents: [{ uri, mimeType: "text/markdown", text }] }
  })
}
