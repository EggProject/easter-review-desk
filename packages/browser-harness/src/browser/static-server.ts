import { config, fixtureAddress } from "../config.ts"
import { createServer } from "node:http"
import type { ServerResponse } from "node:http"
import { readFile, realpath } from "node:fs/promises"
import { extname, resolve, sep } from "node:path"

const contentTypes = new Map<string, string>([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
])

export interface StaticServer {
  readonly url: string
  close(): Promise<void>
}

export function startStaticServer(folder: string): Promise<StaticServer> {
  const root = resolve(folder)
  const server = createServer((request, response) => {
    void send(root, request.url ?? "/", response)
  })
  return new Promise((resolveServer, rejectServer) => {
    server.once("error", rejectServer)
    server.listen(config.fixtures.port, config.fixtures.host, () => {
      const address = server.address()
      if (address === null || typeof address === "string") {
        server.close()
        rejectServer(new Error("static server has no port"))
        return
      }
      resolveServer({
        url: `${fixtureAddress}:${String(address.port)}`,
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

async function send(root: string, requestUrl: string, response: ServerResponse): Promise<void> {
  let pathname: string
  try {
    pathname = decodeURIComponent(new URL(requestUrl, fixtureAddress).pathname)
  } catch {
    response.writeHead(400)
    response.end()
    return
  }
  const file = resolve(root, pathname === "/" ? "index.html" : pathname.replace(/^\/+/, ""))
  const contentType = contentTypes.get(extname(file))
  if (contentType === undefined) {
    response.writeHead(404)
    response.end()
    return
  }
  try {
    const rootReal = await realpath(root)
    const fileReal = await realpath(file)
    if (fileReal !== rootReal && !fileReal.startsWith(rootReal + sep)) {
      response.writeHead(404)
      response.end()
      return
    }
    const body = await readFile(fileReal)
    response.writeHead(200, { "content-type": contentType, "content-length": body.byteLength })
    response.end(body)
  } catch {
    response.writeHead(404)
    response.end()
  }
}
