import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { startService } from "../../src/browser/service.ts"
import { writeFixtureProject } from "./fixture-source.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const tmpRoot = await mkdtemp(join(tmpdir(), "image-variants-fixture-"))
const outDir = await writeFixtureProject(tmpRoot, webFolder)
const marks = await startService("apps/server/test/reviews/marks/serve.ts")

function isServeLine(value: unknown): value is { url: string } {
  return typeof value === "object" && value !== null
    ? typeof Object.entries(value).find(([key]) => key === "url")?.[1] === "string"
    : false
}

let stopped = false
function stop() {
  if (stopped) return
  stopped = true
  void marks.stop()
  rmSync(tmpRoot, { recursive: true, force: true })
}
process.on("exit", stop)
process.on("SIGTERM", () => {
  stop()
  process.exit(0)
})
process.on("SIGINT", () => {
  stop()
  process.exit(0)
})

if (!isServeLine(marks.line)) throw new Error("unexpected mark service line")
const marksUrl = marks.line.url

execFileSync(
  process.execPath,
  [
    join(webFolder, "node_modules/vite/bin/vite.js"),
    "build",
    "--config",
    join(tmpRoot, "vite.config.mts"),
    "--outDir",
    outDir,
    "--emptyOutDir",
  ],
  { cwd: webFolder, stdio: ["ignore", 2, 2] }
)

const snapshot = await Bun.file(
  new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
).text()
const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

// Every write the page makes reaches the real handlers through the proxy, so the suite can read the count back.
let writes = 0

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

async function proxy(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    url.pathname.startsWith("/api/")
  ) {
    writes += 1
  }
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

const index = Bun.file(join(outDir, "index.html"))
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: {
    "/": { GET: () => new Response(index) },
    "/api/events": {
      GET: () =>
        new Response(event, {
          headers: { "content-type": "text/event-stream" },
        }),
    },
    "/fixture/writes": {
      GET: () => new Response(JSON.stringify({ count: writes }), {
        headers: { "content-type": "application/json" },
      }),
    },
    ...(await fileRoutes(join(outDir, "assets"), "/assets")),
    ...(await fileRoutes(
      fileURLToPath(new URL("../../fixtures/prototype/media/", import.meta.url)),
      "/api/media"
    )),
  },
  fetch: (request) => {
    const url = new URL(request.url)
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/fixture/")) {
      return proxy(request)
    }
    return new Response(null, { status: 404 })
  },
})

console.log(JSON.stringify({ url: server.url.origin }))
