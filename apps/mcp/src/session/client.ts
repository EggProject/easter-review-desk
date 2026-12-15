import { Session } from "@easter-review-desk-mcp/contract/domain/session"
import { SessionsGroup } from "@easter-review-desk-mcp/contract/http/sessions/group"
import type { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import { Schema } from "effect"
import { configureServer } from "../config/server.ts"

const endpoint = SessionsGroup.endpoints.announce
const encode = Schema.encodeSync(Schema.fromJsonString(Session))
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Session))

export async function announceSession(session: Session): Promise<Session | ToolError> {
  const request = configureServer(process.argv.slice(2), (address, init) =>
    fetch(new URL(endpoint.path, address), { ...init, redirect: "error" }))
  const response = await request({
    method: endpoint.method,
    headers: { "content-type": "application/json" },
    body: encode(session),
  })
  if (!(response instanceof Response)) return response
  const body = await response.text()
  if (!response.ok) return {
    isError: true,
    content: [{ type: "text", text: `SessionAnnouncementRefused: HTTP ${String(response.status)} ${body}`.trimEnd() }],
  }
  return decode(body)
}
