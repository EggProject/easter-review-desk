import { McpServer } from "@modelcontextprotocol/server"
import { serveStdio } from "@modelcontextprotocol/server/stdio"
import { configureServer } from "../config/server.ts"
import type { ServerFetch, ServerRequest } from "../config/server.ts"

export type FeatureRegistration = (server: McpServer, request: ServerRequest) => void | Promise<void>

export function startStdio(register: FeatureRegistration, send?: ServerFetch) {
  const request = configureServer(process.argv.slice(2), send)
  return serveStdio(async () => {
    const server = new McpServer({ name: "review-desk", version: "0.0.0" }, {
      supportedProtocolVersions: ["2026-07-28"],
      instructions: "Before calling any tool, read skill://review-desk/SKILL.md directly. If you cannot read it, tell the user why and do not call any tools.",
      logger: { debug: console.error, warn: console.error },
    })
    await register(server, request)
    return server
  }, { legacy: "reject", onerror: console.error })
}
