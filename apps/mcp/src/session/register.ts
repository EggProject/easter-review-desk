import type { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import type { ServerRequest } from "../config/server.ts"
import type { FeatureRegistration } from "../stdio/entry.ts"
import { announceSession } from "./client.ts"

const failure = (text: string): ToolError => ({ isError: true, content: [{ type: "text", text }] })

async function startupError(request: ServerRequest): Promise<ToolError | undefined> {
  const id = process.env.CLAUDE_CODE_SESSION_ID
  if (!id) return failure("CLAUDE_CODE_SESSION_ID is required.")
  try {
    const announced = await announceSession(id, request)
    if ("isError" in announced) return announced
    if (announced.id !== id) {
      return failure("The server returned a different session announcement.")
    }
  } catch (error: unknown) {
    return failure(error instanceof Error ? error.message : String(error))
  }
}

export const register: FeatureRegistration = async (server, request) => {
  const error = await startupError(request)
  if (error) server.server.use("tools/call", () => error)
}
