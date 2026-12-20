import { config } from "../config.ts"
import { contractConfig } from "@easter-review-desk-mcp/contract/config"
import { McpServer } from "@modelcontextprotocol/server"
import { serveStdio } from "@modelcontextprotocol/server/stdio"
import { configureServer } from "../config/server.ts"
import type { ServerFetch, ServerRequest } from "../config/server.ts"

export type FeatureRegistration = (server: McpServer, request: ServerRequest) => void | Promise<void>

export function startStdio(register: FeatureRegistration, send?: ServerFetch) {
  const request = configureServer(process.argv.slice(2), send)
  return serveStdio(async () => {
    const server = new McpServer({ name: "review-desk", version: contractConfig.taskVersion }, {
      supportedProtocolVersions: [config.protocolVersion],
      instructions: `Before calling any tool, read ${config.skillUri} directly. If you cannot read it, tell the user why and do not call any tools.`,
      logger: { debug: console.error, warn: console.error },
    })
    await register(server, request)
    return server
  }, { legacy: config.legacy, onerror: console.error })
}
