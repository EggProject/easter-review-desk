import { once } from "node:events"
import { createServer, request } from "node:http"

export async function withRedirectFixture<T>(address: string, run: (fixtureAddress: string) => Promise<T>) {
  const server = createServer((incoming, outgoing) => {
    if (incoming.url !== "/api/events/redirect") {
      outgoing.writeHead(400).end()
      return
    }
    const upstream = request(new URL(incoming.url, address), {
      method: incoming.method,
      headers: incoming.headers,
    }, (reply) => {
      outgoing.writeHead(reply.statusCode ?? 502, reply.headers)
      reply.pipe(outgoing)
    })
    upstream.on("error", () => outgoing.destroy())
    incoming.pipe(upstream)
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  try {
    const bound = server.address()
    if (bound === null || typeof bound === "string") throw new Error("Missing redirect fixture port")
    return await run(`http://127.0.0.1:${String(bound.port)}`)
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error)
        else resolve()
      })
    })
  }
}
