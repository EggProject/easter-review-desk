import { ProtocolError, ProtocolErrorCode } from "@modelcontextprotocol/server"
import { configureServer, type ServerRequest } from "../config/server.ts"

export async function taskRequest(path: string, init?: RequestInit, request: ServerRequest = configureServer(process.argv.slice(2))) {
  const response = await request(init ?? { method: "GET" }, path)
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
