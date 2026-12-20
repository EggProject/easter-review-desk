import { probeBase } from "./config.ts"
import { config } from "../../src/config.ts"
import { readFile } from "node:fs/promises"
import { createServer, request } from "node:http"
import { basename, extname, join } from "node:path"

const types: Partial<Record<string, string>> = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" }

export interface DeskOrigin {
  readonly port: number
  close(): Promise<void>
}

// Chrome lets an insecure page reach a loopback API only when the page itself came from the network,
// so the desk page and its API share one real HTTP origin, as they do when the server serves the app
export async function startDeskOrigin(dist: string, serviceUrl: string): Promise<DeskOrigin> {
  const server = createServer((incoming, outgoing) => {
    const target = new URL(incoming.url ?? "/", serviceUrl)
    if (target.pathname.startsWith("/api/")) {
      const forward = request(target, { method: incoming.method, headers: incoming.headers }, (answer) => {
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(outgoing)
      })
      forward.on("error", () => outgoing.destroy())
      incoming.pipe(forward)
      return
    }
    const index = target.pathname === `${probeBase}index.html`
    if (!index && !target.pathname.startsWith(`${probeBase}assets/`)) {
      outgoing.writeHead(404).end()
      return
    }
    const file = index
      ? join(dist, "index.html")
      : join(dist, "assets", basename(target.pathname))
    readFile(file).then(
      (body) => outgoing.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body),
      () => outgoing.writeHead(404).end(),
    )
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(config.fixtures.port, config.fixtures.host, resolve)
  })
  const address = server.address()
  if (address === null || typeof address === "string") throw new Error("the desk origin has no port")
  return {
    port: address.port,
    close: () => new Promise((resolve) => {
      server.closeAllConnections()
      server.close(() => {
        resolve()
      })
    }),
  }
}
