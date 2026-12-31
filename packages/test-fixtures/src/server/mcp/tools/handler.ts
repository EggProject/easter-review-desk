import { isJSONRPCResponse } from "@modelcontextprotocol/server"
import { Predicate } from "effect"

export function requestHandler(address: string, version: string, fetch: (request: Request) => Promise<Response>) {
  let index = 0
  return async (method: string, params: object) => {
    const key = Predicate.hasProperty(params, "name") ? params.name : Predicate.hasProperty(params, "taskId") ? params.taskId : undefined
    const id = ++index
    const response = await fetch(new Request(new URL("/mcp", address).href, {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream", "content-type": "application/json",
        "mcp-method": method, "mcp-protocol-version": version,
        ...(typeof key === "string" ? { "mcp-name": key } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }))
    const frame: unknown = await response.json()
    if (!isJSONRPCResponse(frame) || frame.id !== id) throw new Error(JSON.stringify(frame))
    return frame
  }
}
