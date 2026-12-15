import type { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import type { FeatureRegistration } from "../stdio/entry.ts"
import { announceSession } from "./client.ts"
import { workingFolder } from "./folder.ts"

const failure = (text: string): ToolError => ({ isError: true, content: [{ type: "text", text }] })

async function startupError(): Promise<ToolError | undefined> {
  const id = process.env.CLAUDE_CODE_SESSION_ID
  if (!id) return failure("CLAUDE_CODE_SESSION_ID is required.")
  try {
    const folder = workingFolder()
    const announced = await announceSession({ id, folder })
    if ("isError" in announced) return announced
    if (announced.id !== id || announced.folder !== folder) {
      return failure("The server returned a different session announcement.")
    }
  } catch (error: unknown) {
    return failure(error instanceof Error ? error.message : String(error))
  }
}

export const register: FeatureRegistration = async (server) => {
  const error = await startupError()
  if (error) server.server.use("tools/call", () => error)
}
