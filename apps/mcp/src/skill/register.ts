import { readFile } from "node:fs/promises"
import { ResourceNotFoundError } from "@modelcontextprotocol/server"
import type { McpServer } from "@modelcontextprotocol/server"

const uri = "skill://review-desk/SKILL.md"

export async function register({ server }: McpServer) {
  const text = await readFile(new URL("./SKILL.md", import.meta.url), "utf8")
  server.registerCapabilities({ resources: {} })
  server.setRequestHandler("resources/list", () => ({ resources: [] }))
  server.setRequestHandler("resources/templates/list", () => ({ resourceTemplates: [] }))
  server.setRequestHandler("resources/read", ({ params }) => {
    if (params.uri !== uri) throw new ResourceNotFoundError(params.uri)
    return { contents: [{ uri, mimeType: "text/markdown", text }] }
  })
}
