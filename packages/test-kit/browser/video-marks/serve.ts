import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { startService } from "../../src/browser/service.ts"
import { writeFixtureProject } from "./fixture-source.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const tmpRoot = await mkdtemp(join(tmpdir(), "video-marks-fixture-"))
let marks: Awaited<ReturnType<typeof startService>> | undefined
// The cleanup is registered the moment the folder exists, so a later failed setup still removes it.
let stopped = false
function stopSync() {
  if (stopped) return
  stopped = true
  void marks?.stop()
  rmSync(tmpRoot, { recursive: true, force: true })
}
process.on("exit", stopSync)

function isServeLine(value: unknown): value is { url: string } {
  if (typeof value !== "object" || value === null) return false
  return Object.entries(value).some(
    ([key, field]) => key === "url" && typeof field === "string"
  )
}

let outDir = ""
let marksUrl = ""
try {
  outDir = await writeFixtureProject(tmpRoot, webFolder)
  marks = await startService("apps/server/test/reviews/marks/serve.ts")
  if (!isServeLine(marks.line)) throw new Error("unexpected mark service line")
  marksUrl = marks.line.url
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
} catch (error) {
  await marks?.stop()
  stopSync()
  throw error
}

async function stop() {
  if (marks !== undefined) await marks.stop()
  stopSync()
}
process.on("SIGTERM", () => {
  void stop().then(() => {
    process.exit(0)
  })
})
process.on("SIGINT", () => {
  void stop().then(() => {
    process.exit(0)
  })
})

const snapshot = await Bun.file(
  new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
).text()
const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

const recordingPath = fileURLToPath(
  new URL("../../fixtures/prototype/media/recording.mp4", import.meta.url)
)

function serveRecording(request: Request): Response {
  const file = Bun.file(recordingPath)
  const size = file.size
  const range = request.headers.get("range")
  if (range === null) {
    return new Response(file, {
      headers: {
        "accept-ranges": "bytes",
        "content-type": "video/mp4",
        "content-length": String(size),
      },
    })
  }
  const match = /^bytes=(\d+)-(\d*)$/.exec(range)
  if (match === null) {
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${String(size)}` },
    })
  }
  const start = Number(match[1])
  const end = match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (start >= size || start > end) {
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${String(size)}` },
    })
  }
  return new Response(file.slice(start, end + 1), {
    status: 206,
    headers: {
      "accept-ranges": "bytes",
      "content-type": "video/mp4",
      "content-length": String(end - start + 1),
      "content-range": `bytes ${String(start)}-${String(end)}/${String(size)}`,
    },
  })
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

const refusalReasons = [
  "kind",
  "option",
  "note",
  "status",
  "reason",
  "author",
  "unreviewed",
] as const
type RefusalReason = (typeof refusalReasons)[number]

function isRefusalReason(value: unknown): value is RefusalReason {
  return refusalReasons.some((reason) => reason === value)
}

function readRefusalReason(value: unknown): RefusalReason | undefined {
  if (typeof value !== "object" || value === null) return undefined
  const reason: unknown = Object.entries(value).find(
    ([key]) => key === "reason"
  )?.[1]
  return isRefusalReason(reason) ? reason : undefined
}

let pendingRefusal: RefusalReason | undefined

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

async function saveMark(request: Request): Promise<Response> {
  if (pendingRefusal !== undefined) {
    const reason = pendingRefusal
    pendingRefusal = undefined
    return Response.json({ _tag: "Refused", reason }, { status: 409 })
  }
  return proxy(request)
}

const index = Bun.file(join(outDir, "index.html"))
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: {
    "/": { GET: () => new Response(index) },
    "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
    "/api/events": {
      GET: () =>
        new Response(event, {
          headers: { "content-type": "text/event-stream" },
        }),
    },
    "/api/media/recording.mp4": {
      GET: (request) => serveRecording(request),
    },
    "/fixture/refuse-next-mark": {
      POST: async (request) => {
        const raw: unknown = await request.json()
        const reason = readRefusalReason(raw)
        if (reason === undefined) return new Response(null, { status: 400 })
        pendingRefusal = reason
        return new Response(null, { status: 204 })
      },
    },
    ...(await fileRoutes(join(outDir, "assets"), "/assets")),
  },
  fetch: (request) => {
    const url = new URL(request.url)
    if (
      request.method === "POST" &&
      /^\/api\/reviews\/[^/]+\/markers$/.test(url.pathname)
    ) {
      return saveMark(request)
    }
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/fixture/")) {
      return proxy(request)
    }
    return new Response(null, { status: 404 })
  },
})

console.log(JSON.stringify({ url: server.url.origin }))
