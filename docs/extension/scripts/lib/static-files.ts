import { once } from "node:events"
import { readFile, realpath } from "node:fs/promises"
import { createServer, type Server } from "node:http"
import { extname, isAbsolute, relative, resolve, sep } from "node:path"

const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".gif", "image/gif"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".txt", "text/plain; charset=utf-8"],
  [".wasm", "application/wasm"],
  [".webp", "image/webp"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
])

function isInside(root: string, path: string) {
  const fromRoot = relative(root, path)
  return (
    fromRoot !== ".." &&
    !fromRoot.startsWith(`..${sep}`) &&
    !isAbsolute(fromRoot)
  )
}

export async function resolveStaticFile(
  root: string,
  url: string,
  canonicalize: (path: string) => Promise<string> = realpath
) {
  try {
    const [encodedPath = ""] = url.split("?", 1)
    const pathname = decodeURIComponent(encodedPath)
    if (!pathname.startsWith("/")) return
    const path = resolve(root, pathname === "/" ? "index.html" : `.${pathname}`)
    if (!isInside(root, path)) return
    const real = await canonicalize(path)
    if (!isInside(root, real)) return
    return {
      path: real,
      contentType:
        contentTypes.get(extname(path).toLowerCase()) ??
        "application/octet-stream",
    }
  } catch {
    return undefined
  }
}

export function staticServer(root: string) {
  return createServer(async (request, response) => {
    const file = await resolveStaticFile(root, request.url ?? "")
    try {
      if (file) {
        const body = await readFile(file.path)
        response.writeHead(200, { "Content-Type": file.contentType }).end(body)
        return
      }
    } catch {
      // Missing files and directories use the same response as rejected paths.
    }
    response.writeHead(404).end()
  })
}

export async function serve(server: Server) {
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string")
    throw new Error("Missing HTTP address")
  return `http://127.0.0.1:${address.port}/`
}

export async function closeServer(server: Server | undefined) {
  if (!server?.listening) return
  const closed = new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()))
  })
  server.closeAllConnections()
  await closed
}
