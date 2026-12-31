import { staticResponse } from "../../../../scripts/browser/assets.ts"
import { config } from "@easter-review-desk/browser-harness/config"

const api = process.argv[2]
if (!api) throw new Error("Missing batch fixture origin")
const origin = new URL(api).origin

const encoder = new TextEncoder()
const streams = new Set<ReadableStreamDefaultController<Uint8Array>>()
let deskState: unknown
function encodeEvent(payload: unknown) {
  return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
}

function broadcast(payload: unknown) {
  const chunk = encodeEvent(payload)
  for (const stream of streams) {
    try {
      stream.enqueue(chunk)
    } catch {
      streams.delete(stream)
    }
  }
}

const server = Bun.serve({
  hostname: config.fixtures.host,
  port: config.fixtures.port,
  idleTimeout: 0,
  async fetch(request) {
    const url = new URL(request.url)
    if (url.pathname === "/api/events" && request.method === "GET") {
      let controller: ReadableStreamDefaultController<Uint8Array> | undefined
      const stream = new ReadableStream<Uint8Array>({
        start(current) {
          controller = current
          streams.add(current)
          current.enqueue(encoder.encode(": connected\n\n"))
          if (deskState !== undefined) {
            current.enqueue(encodeEvent({ kind: "snapshot", state: deskState }))
          }
        },
        cancel() {
          if (controller) streams.delete(controller)
        },
      })
      return new Response(stream, {
        headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
      })
    }
    if (url.pathname === "/event-feed/desk" && request.method === "POST") {
      const state: unknown = await request.json()
      deskState = state
      return new Response(null, { status: 204 })
    }
    if (url.pathname === "/event-feed/publish" && request.method === "POST") {
      const event: unknown = await request.json()
      broadcast(event)
      return new Response(null, { status: 204 })
    }
    if (url.pathname === "/event-feed/drop" && request.method === "POST") {
      if (streams.size === 0) return new Response("No active event stream", { status: 409 })
      for (const controller of [...streams]) {
        try {
          controller.close()
        } catch {
          streams.delete(controller)
        }
      }
      streams.clear()
      return new Response(null, { status: 204 })
    }
    // Keep requests in the browser network stack, including the sequential bulk writes.
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/fixture/")) {
      const headers = new Headers(request.headers)
      headers.delete("host")
      return fetch(origin + url.pathname + url.search, {
        method: request.method,
        headers,
        body: request.body,
      })
    }
    return staticResponse("batch-results", url.pathname)
  },
})
const shutdown = Promise.withResolvers<undefined>()
process.once("SIGTERM", () => { shutdown.resolve(undefined) })
process.once("SIGINT", () => { shutdown.resolve(undefined) })
console.log(JSON.stringify({ url: server.url.origin }))
await shutdown.promise
for (const stream of streams) stream.close()
await server.stop()
