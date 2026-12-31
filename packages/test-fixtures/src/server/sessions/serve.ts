import { SessionIdentity } from "@easter-review-desk/http-contract/sessions/group"
import { Schema } from "effect"

export const decodeSession = Schema.decodeUnknownSync(Schema.fromJsonString(SessionIdentity))

export function sessionProbe(sample: unknown, announceWorker: (address: URL, id: string) => Promise<unknown>) {
  return async (request: Request, address: URL) => {
    const { pathname } = new URL(request.url)
    if (pathname === "/probe/cart") return Response.json(sample)
    if (pathname === "/probe/restart" && request.method === "POST") {
      await announceWorker(address, "worker-restarted")
      return new Response(null, { status: 204 })
    }
    return new Response(null, { status: 404 })
  }
}
