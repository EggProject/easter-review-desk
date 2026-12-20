import { config } from "../config.ts"
import { inspect } from "node:util"
import type { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"

export type ServerFetch = (address: string, init: RequestInit, path?: string) => Promise<Response>
export type ServerRequest = (init: RequestInit, path?: string) => Promise<Response | ToolError>

function toolError(text: string): ToolError {
  return { isError: true, content: [{ type: "text", text }] }
}

const sendServer: ServerFetch = (address, init, path) =>
  fetch(path === undefined ? address : new URL(path, address), { ...init, redirect: config.redirect })

export function checkServerAddress(address: string): ToolError | undefined {
  if (!/^https?:\/\/[^/?#\\\s][^\\\s]*$/i.test(address) || !URL.canParse(address)) {
    return toolError("ServerAddressInvalid: A szerver címe érvénytelen.")
  }
}

export function serverAddress(args: readonly string[]): string | undefined {
  const flag = args.indexOf("--server")
  return flag < 0 ? undefined : args[flag + 1]
}

export function configureServer(args: readonly string[], send: ServerFetch = sendServer): ServerRequest {
  const address = serverAddress(args)
  if (address === undefined || address.startsWith("--")) {
    return () => Promise.resolve(toolError("ServerAddressMissing: Hiányzik a szerver címe."))
  }
  const invalidAddress = checkServerAddress(address)
  if (invalidAddress) return () => Promise.resolve(invalidAddress)
  return async (init, path) => {
    try {
      return await send(address, init, path)
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : inspect(cause)
      return toolError(`ServerUnreachable: A szerver nem érhető el. Ok: ${detail}`)
    }
  }
}
