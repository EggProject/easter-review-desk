import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Schema } from "effect"
import { configureServer } from "../../config/server.ts"

export type ReviewChangeRequest = (path: string, init: RequestInit & { method: "GET" | "POST" }) => Promise<Response>

const decodeRefused = Schema.decodeUnknownOption(Schema.fromJsonString(Refused))

export function reviewChangeRequest(args: readonly string[] = process.argv.slice(2)): ReviewChangeRequest {
  return async (path, init) => {
    const send = configureServer(args, (address, request) =>
      fetch(new URL(path, address), { ...request, redirect: "error" }))
    const response = await send(init)
    if (!(response instanceof Response)) throw new Error(response.content[0].text)
    return response
  }
}

export async function failure(
  response: Response,
  prefix: string,
  refusals: Partial<Record<Refused["reason"], string>>,
): Promise<Error> {
  const body = await response.text()
  const refused = decodeRefused(body)
  const reason = response.status === 409 && refused._tag === "Some" ? refusals[refused.value.reason] : undefined
  if (reason !== undefined) return new Error(`${prefix}: ${reason}.`)
  return new Error(body ? `${prefix}: HTTP ${String(response.status)}: ${body}` : `${prefix}: HTTP ${String(response.status)}.`)
}
