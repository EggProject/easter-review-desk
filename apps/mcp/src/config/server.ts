import { inspect } from "node:util"
import type { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"

export type ServerFetch = (address: string, init: RequestInit) => Promise<Response>
export type ServerRequest = (init: RequestInit) => Promise<Response | ToolError>

function toolError(text: string): ToolError {
  return { isError: true, content: [{ type: "text", text }] }
}

export function checkServerAddress(address: string): ToolError | undefined {
  if (!/^https?:\/\/[^/?#\\\s][^\\\s]*$/i.test(address) || !URL.canParse(address)) {
    return toolError("ServerAddressInvalid: A szerver címe érvénytelen.")
  }
}

export function configureServer(args: readonly string[], send: ServerFetch = fetch): ServerRequest {
  const flag = args.indexOf("--server")
  const address = flag < 0 ? undefined : args[flag + 1]
  if (address === undefined || address.startsWith("--")) {
    return () => Promise.resolve(toolError("ServerAddressMissing: Hiányzik a szerver címe."))
  }
  const invalidAddress = checkServerAddress(address)
  if (invalidAddress) return () => Promise.resolve(invalidAddress)
  return async (init) => {
    try {
      return await send(address, init)
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : inspect(cause)
      return toolError(`ServerUnreachable: A szerver nem érhető el. Ok: ${detail}`)
    }
  }
}
