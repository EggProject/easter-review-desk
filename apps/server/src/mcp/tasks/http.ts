import { ProtocolError, ProtocolErrorCode } from "@modelcontextprotocol/server"
import type { ServerRequest } from "../config/server.ts"

export async function taskRequest(request: ServerRequest, path: string, init: RequestInit = { method: "GET" }) {
  const response = await request(init, path)
  if (!(response instanceof Response)) throw new ProtocolError(ProtocolErrorCode.InternalError, response.content[0].text)
  return response
}

export async function taskJson(response: Response, unknownReason: string): Promise<unknown> {
  if (response.status === 404) throw new ProtocolError(ProtocolErrorCode.InvalidParams, unknownReason)
  if (!response.ok) {
    const reason = await response.text()
    throw new ProtocolError(ProtocolErrorCode.InternalError, `HTTP ${String(response.status)}${reason ? `: ${reason}` : ""}`)
  }
  return response.json()
}
