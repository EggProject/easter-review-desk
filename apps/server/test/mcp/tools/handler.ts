import { config as transportSettings, config } from "../../../src/settings.ts"
import { requestHandler } from "@easter-review-desk/test-fixtures/server/mcp/tools/handler"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server"
import { randomUUID } from "node:crypto"
import type { ServerRequest } from "@easter-review-desk/hyper-transport/mcp/config/server"
import { transfers } from "@easter-review-desk/hyper-transport/mcp/media/transfers"

type Register = (server: McpServer, request: ServerRequest) => void

export function handler(address: string, register: Register, project: string, files = transfers(transportSettings.mcp, address, randomUUID(), Date.now)) {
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
  return requestHandler(address, config.mcp.protocolVersion, request => mcp.fetch(request))
}

export type Wire = ReturnType<typeof handler>

export async function mediaFixture(address: string, register: Register, project: string, use: (rpc: Wire) => Promise<void>) {
  const listener = Bun.serve({
    hostname: kit.fixtures.host, port: kit.fixtures.port,
    fetch: (req): Promise<Response> => files.handle(req, (source) => fetch(new URL(new URL(source.url).pathname, address))),
  })
  const files = transfers(transportSettings.mcp, listener.url.origin, randomUUID(), Date.now)
  try {
    await use(handler(address, register, project, files))
  } finally {
    await listener.stop(true)
  }
}
