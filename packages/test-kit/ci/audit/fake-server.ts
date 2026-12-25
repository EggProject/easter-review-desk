import { once } from "node:events"
import { createServer } from "node:http"
import { text } from "node:stream/consumers"
import { createGunzip } from "node:zlib"

// A text goes out as it stands, everything else as JSON.
export interface Answer {
  readonly body: unknown
  readonly status: number
}

export interface Server {
  readonly address: string
  readonly close: () => void
}

export async function startServer(answerTo: (call: string, body: string) => Answer): Promise<Server> {
  const server = createServer((request, response) => {
    // The questions of npm arrive compressed.
    const content = request.headers["content-encoding"] === "gzip" ? request.pipe(createGunzip()) : request
    void text(content).then((question) => {
      const { body, status } = answerTo(`${String(request.method)} ${String(request.url)}`, question)
      response.writeHead(status, { "content-type": "application/json" }).end(typeof body === "string" ? body : JSON.stringify(body))
    })
  }).listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  if (address === null || typeof address === "string") throw new Error("the server has no port")
  return { address: `http://127.0.0.1:${String(address.port)}/`, close: () => { server.close() } }
}
