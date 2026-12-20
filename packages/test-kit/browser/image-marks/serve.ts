import { eventsRoutes } from "@easter-review-desk-mcp/contract/http/events/group"
import { receivePage } from "../../../../scripts/browser/receive-page.mts"
import { config } from "../../src/config.ts"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startService, type StartedService } from "../../src/browser/service.ts"

function isServeLine(value: unknown): value is { url: string } {
  if (typeof value !== "object" || value === null) return false
  return typeof Object.entries(value).find(([key]) => key === "url")?.[1] === "string"
}

async function fileRoutes(folder: string, prefix: string) {
  const files = await readdir(folder, { withFileTypes: true })
  return Object.fromEntries(
    files
      .filter((entry) => entry.isFile())
      .map(({ name }) => {
        const path = encodeURIComponent(name)
        const file = Bun.file(join(folder, name))
        return [`${prefix}/${path}`, { GET: () => new Response(file) }]
      })
  )
}

let marksUrl = ""
async function proxy(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const target = new URL(url.pathname + url.search, marksUrl)
  const headers = new Headers(request.headers)
  headers.delete("host")
  const hasBody = request.method !== "GET" && request.method !== "HEAD"
  return fetch(target, {
    method: request.method,
    headers,
    ...(hasBody ? { body: await request.arrayBuffer() } : {}),
  })
}

const shutdown = Promise.withResolvers<undefined>()
process.once("SIGTERM", () => { shutdown.resolve(undefined) })
process.once("SIGINT", () => { shutdown.resolve(undefined) })
const tmpRoot = await mkdtemp(join(tmpdir(), "image-marks-fixture-"))
let marks: StartedService | undefined
try {
  const outDir = await receivePage("image-marks", tmpRoot)
  marks = await startService("apps/server/test/reviews/marks/serve.ts")
  if (!isServeLine(marks.line)) throw new Error("unexpected mark service line")
  marksUrl = marks.line.url
  const index = Bun.file(join(outDir, "index.html"))
  const server = Bun.serve({
    hostname: config.fixtures.host,
    port: config.fixtures.port,
    routes: {
      "/": { GET: () => new Response(index) },
      "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
      // The fixture supplies initial state and its own mark actions, with no live updates.
      [eventsRoutes.stream]: { GET: () => new Response(null, { status: 204 }) },
      ...(await fileRoutes(join(outDir, "assets"), "/assets")),
    },
    fetch: (request) => {
      const url = new URL(request.url)
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/fixture/")) {
        return proxy(request)
      }
      return new Response(null, { status: 404 })
    },
  })
  try {
    console.log(JSON.stringify({ url: server.url.origin }))
    await shutdown.promise
  } finally {
    await server.stop(true)
  }
} finally {
  try {
    await marks?.stop()
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true })
  }
}
