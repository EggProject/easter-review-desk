import type { ToolError } from "@easter-review-desk/contract/mcp/errors"
import type { Transfers } from "../media/transfers.ts"

export type ServerRequest = ((init: RequestInit, path: string) => Promise<Response | ToolError>) & { files: Transfers }
