import { SessionIdRequired, SessionNotFound, SessionsGroup } from "@easter-review-desk/contract/http/sessions/group"
import type { McpServer } from "@modelcontextprotocol/server"
import { randomUUID } from "node:crypto"
import type { ServerRequest } from "../config/server.ts"
import { announceSession } from "./client.ts"

export async function requireSession(request: ServerRequest, id?: string) {
  if (!id) throw new SessionIdRequired({ message: "A session ID is required." })
  const endpoint = SessionsGroup.endpoints.read
  const response = await request({ method: endpoint.method }, endpoint.path.replace(":sessionId", encodeURIComponent(id)))
  if (!(response instanceof Response) || !response.ok) throw new SessionNotFound({ message: "Session not found." })
  return id
}

export function register(server: McpServer, request: ServerRequest) {
  server.registerTool("session_open", { description: "Open one shared Desk session and retain session_id." }, async () => {
    const session = await announceSession(randomUUID(), request)
    if ("isError" in session) return { isError: true, content: [...session.content] }
    return { content: [{ type: "text", text: session.id }], structuredContent: { session_id: session.id } }
  })
}


export function sessionError(cause: unknown) {
  if (cause instanceof SessionIdRequired || cause instanceof SessionNotFound) {
    return {
      isError: true as const,
      content: [{ type: "text" as const, text: cause.message }],
      structuredContent: { _tag: cause._tag, message: cause.message },
    }
  }
}
