import { config as kit } from "@easter-review-desk/test-kit/config"
import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { createMcpHandler, isJSONRPCResponse, McpServer } from "@modelcontextprotocol/server"
import { randomUUID } from "node:crypto"
import { Predicate } from "effect"
import { config } from "../../../src/config.ts"
import type { ServerRequest } from "../../../src/mcp/config/server.ts"
import { transfers } from "../../../src/mcp/media/transfers.ts"

type Register = (server: McpServer, request: ServerRequest) => void

export function handler(address: string, register: Register, project: string, files = transfers(address, randomUUID(), Date.now)) {
  const request = Object.assign((init: RequestInit, path: string) => {
    if (/^\/api\/sessions\/[^/]+$/.test(path)) return Promise.resolve(Response.json({ id: path.split("/").at(-1) }))
    const headers = new Headers(init.headers)
    headers.set("x-test-project-address", project)
    return fetch(new URL(path, address), { ...init, headers, redirect: "error" })
  }, { files })
  const mcp = createMcpHandler(() => {
    const server = new McpServer({ name: "review-desk", version: contractConfig.taskVersion }, {
      supportedProtocolVersions: [config.mcp.protocolVersion],
    })
    register(server, request)
    return server
  }, { legacy: "reject" })
  let index = 0
  return async (method: string, params: object) => {
    const key = Predicate.hasProperty(params, "name") ? params.name : Predicate.hasProperty(params, "taskId") ? params.taskId : undefined
    const id = ++index
    const response = await mcp.fetch(new Request(new URL("/mcp", address).href, {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream", "content-type": "application/json",
        "mcp-method": method, "mcp-protocol-version": config.mcp.protocolVersion,
        ...(typeof key === "string" ? { "mcp-name": key } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }))
    const frame: unknown = await response.json()
    if (!isJSONRPCResponse(frame) || frame.id !== id) throw new Error(JSON.stringify(frame))
    return frame
  }
}

export type Wire = ReturnType<typeof handler>

export async function mediaFixture(address: string, register: Register, project: string, use: (rpc: Wire) => Promise<void>) {
  const listener = Bun.serve({
    hostname: kit.fixtures.host, port: kit.fixtures.port,
    fetch: (req): Promise<Response> => files.handle(req, (source) => fetch(new URL(new URL(source.url).pathname, address))),
  })
  const files = transfers(listener.url.origin, randomUUID(), Date.now)
  try {
    await use(handler(address, register, project, files))
  } finally {
    await listener.stop(true)
  }
}
