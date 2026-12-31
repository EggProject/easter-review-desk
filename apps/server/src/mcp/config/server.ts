import type { ToolError } from "@easter-review-desk/mcp-contract/errors"
import type { Transfers } from "../media/transfers.ts"

export type ServerRequest = ((init: RequestInit, path: string) => Promise<Response | ToolError>) & { files: Transfers }
