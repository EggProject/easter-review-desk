import { SessionIdentity, SessionsGroup } from "@easter-review-desk/contract/http/sessions/group"
import type { ToolError } from "@easter-review-desk/contract/mcp/errors"
import { Schema } from "effect"
import type { ServerRequest } from "../config/server.ts"

const endpoint = SessionsGroup.endpoints.announce
const encode = Schema.encodeSync(Schema.fromJsonString(SessionIdentity))
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(SessionIdentity))

export async function announceSession(
  id: string, request: (...args: Parameters<ServerRequest>) => ReturnType<ServerRequest>,
): Promise<typeof SessionIdentity.Type | ToolError> {
  const response = await request({
    method: endpoint.method,
    headers: { "content-type": "application/json" },
    body: encode({ id }),
  }, endpoint.path)
  if (!(response instanceof Response)) return response
  const body = await response.text()
  if (!response.ok) return {
    isError: true,
    content: [{ type: "text", text: `SessionAnnouncementRefused: HTTP ${String(response.status)} ${body}`.trimEnd() }],
  }
  return decode(body)
}
