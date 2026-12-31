import { requireMcpAuth } from "@better-auth/mcp"
import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server"
import { config } from "../config.ts"
import type { Transfers } from "../mcp/media/transfers.ts"
import { register } from "../mcp/registration/register.ts"
import type { Identity } from "./identity.ts"

export function protectedMcp(auth: Identity, desk: string, files: Transfers, dispatch: (request: Request) => Promise<Response>) {
  const send = (init: RequestInit, path: string) => dispatch(new Request(new URL(path, desk), init))
  const handler = createMcpHandler(({ era }) => {
    const server = new McpServer({ name: "review-desk", version: contractConfig.taskVersion }, {
      supportedProtocolVersions: [era === "legacy" ? config.mcp.legacyProtocolVersion : config.mcp.protocolVersion],
      instructions: `Before calling any tool, read ${config.mcp.skillUri} directly. If you cannot read it, tell the user why and do not call any tools.`,
    })
    register(server, Object.assign(send, { files }), desk)
    return server
  }, { legacy: "stateless" })
  return requireMcpAuth(auth, (request) => handler.fetch(request), {
    resource: new URL("/mcp", desk).href,
    requiredScopes: [config.mcp.scope],
    challengeScopes: [config.mcp.scope, "offline_access"],
  })
}
