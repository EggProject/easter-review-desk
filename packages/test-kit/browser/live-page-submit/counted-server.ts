import { config, fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { createServer } from "node:http"
import type { IncomingMessage, ServerResponse } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, resolve, sep } from "node:path"

const contentTypes = new Map<string, string>([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
])

interface CountedRequest {
  readonly method: string
  readonly path: string
}

export interface CountedServer {
  readonly url: string
  readonly requests: readonly CountedRequest[]
  close(): Promise<void>
}

export function startCountedServer(
  folder: string,
  route?: (path: string, request: IncomingMessage, response: ServerResponse) => Promise<boolean>,
  port = config.fixtures.port,
): Promise<CountedServer> {
  const root = resolve(folder)
  const requests: CountedRequest[] = []
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", fixtureAddress).pathname
    requests.push({ method: request.method ?? "GET", path })
    void (async () => {
      if (await route?.(path, request, response)) return
      await send(root, path, response)
    })().catch((error: unknown) => { response.destroy(error instanceof Error ? error : new Error(String(error))) })
  })
  return new Promise((resolveServer, rejectServer) => {
    server.once("error", rejectServer)
    server.listen(port, config.fixtures.host, () => {
      const address = server.address()
      if (address === null || typeof address === "string") {
        server.close()
        rejectServer(new Error("fixture server has no port"))
        return
      }
      resolveServer({
        url: `${fixtureAddress}:${String(address.port)}`,
        requests,
        close: () =>
          new Promise((resolveClose, rejectClose) => {
            server.close((error) => {
              if (error === undefined) resolveClose()
              else rejectClose(error)
            })
          }),
      })
    })
  })
}

async function send(root: string, pathname: string, response: ServerResponse): Promise<void> {
  const path = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "")
  const file = resolve(root, path)
  if (!file.startsWith(root + sep) && file !== root) {
    response.writeHead(404)
    response.end()
    return
  }
  const contentType = contentTypes.get(extname(file))
  if (contentType === undefined) {
    response.writeHead(404)
    response.end()
    return
  }
  try {
    const body = await readFile(file)
    response.writeHead(200, { "content-type": contentType, "content-length": body.byteLength })
    response.end(body)
  } catch {
    response.writeHead(404)
    response.end()
  }
}
