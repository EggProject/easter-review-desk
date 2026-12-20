import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { Schema } from "effect"

const decodeRequest = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  sessionId: Schema.NonEmptyString,
})))

export function startHttpFixture(identity: string) {
  const writes: { address: string; sessionId: string }[] = []
  const server = Bun.serve({
    hostname: kit.fixtures.host,
    port: kit.fixtures.port,
    async fetch(request) {
      const address = request.headers.get("x-stdio-project-address")
      if (request.method !== "POST" || address === null) return new Response(null, { status: 400 })
      writes.push({ address, ...decodeRequest(await request.text()) })
      return new Response(identity)
    },
  })
  return { server, writes }
}
