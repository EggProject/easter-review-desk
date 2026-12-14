import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { writeFixtureProject } from "./fixture-source.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const marksEntry = fileURLToPath(
  new URL("../../../../apps/server/test/reviews/marks/serve.ts", import.meta.url)
)
const repositoryRoot = fileURLToPath(new URL("../../../..", import.meta.url))
const tmpRoot = await mkdtemp(join(tmpdir(), "image-marks-fixture-"))
const outDir = await writeFixtureProject(tmpRoot, webFolder)

const marksProcess = Bun.spawn([process.execPath, marksEntry], {
  cwd: repositoryRoot,
  stdout: "pipe",
  stderr: "inherit",
})

let stopped = false
function stop() {
  if (stopped) return
  stopped = true
  marksProcess.kill()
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

function isServeLine(value: unknown): value is { url: string } {
  if (typeof value !== "object" || value === null) return false
  return typeof Object.entries(value).find(([key]) => key === "url")?.[1] === "string"
}

const decoder = new TextDecoder()
let marksBuffer = ""
let marksUrl: string | undefined
const reader = marksProcess.stdout.getReader()
while (marksUrl === undefined) {
  const chunk = await reader.read()
  if (chunk.done) throw new Error("The mark service ended before its first line")
  marksBuffer += decoder.decode(chunk.value, { stream: true })
  const newline = marksBuffer.indexOf("\n")
  if (newline === -1) continue
  const line: unknown = JSON.parse(marksBuffer.slice(0, newline))
  if (!isServeLine(line)) throw new Error("unexpected mark service line")
  marksUrl = line.url
}
reader.releaseLock()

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

console.log(JSON.stringify({ url: server.url.origin }))
