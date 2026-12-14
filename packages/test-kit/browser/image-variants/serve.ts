import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { writeFixtureProject } from "./fixture-source.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))

let tmpRoot: string | undefined
let marks: StartedService | undefined
let server: ReturnType<typeof Bun.serve> | undefined
let cleaning: Promise<void> | undefined

function cleanup(): Promise<void> {
  if (cleaning !== undefined) return cleaning
  cleaning = (async () => {
    try {
      if (server !== undefined) await server.stop(true)
      if (marks !== undefined) await marks.stop()
    } finally {
      if (tmpRoot !== undefined) rmSync(tmpRoot, { recursive: true, force: true })
    }
  })()
  return cleaning
}

async function shutdown(): Promise<void> {
  try {
    await cleanup()
  } finally {
    process.exit(0)
  }
}

process.on("SIGTERM", () => {
  void shutdown()
})
process.on("SIGINT", () => {
  void shutdown()
})

function isServeLine(value: unknown): value is { url: string } {
  return typeof value === "object" && value !== null
    ? typeof Object.entries(value).find(([key]) => key === "url")?.[1] === "string"
    : false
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

interface Refusal {
  remaining: number
  readonly message: string
}

const refusals = new Map<string, Refusal>()

function readRefusal(value: unknown): {
  reviewId: string
  message: string
  count: number
} {
  if (typeof value !== "object" || value === null)
    throw new Error("unexpected refusal request")
  const field = (name: string): unknown =>
    Object.entries(value).find(([key]) => key === name)?.[1]
  const reviewId = field("reviewId")
  const message = field("message")
  const count = field("count")
  if (
    typeof reviewId !== "string" ||
    reviewId === "" ||
    typeof message !== "string" ||
    message === "" ||
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 1
  )
    throw new Error("unexpected refusal request")
  return { reviewId, message, count }
}

let marksUrl = ""

async function proxy(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (request.method === "POST") {
    const match = /^\/api\/reviews\/([^/]+)\/markers$/.exec(url.pathname)
    const captured = match?.[1]
    if (captured !== undefined) {
      const reviewId = decodeURIComponent(captured)
      const refusal = refusals.get(reviewId)
      if (refusal !== undefined && refusal.remaining > 0) {
        refusal.remaining -= 1
        if (refusal.remaining === 0) refusals.delete(reviewId)
        return new Response(JSON.stringify({ message: refusal.message }), {
          status: 409,
          headers: { "content-type": "application/json" },
        })
      }
    }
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

try {
  tmpRoot = await mkdtemp(join(tmpdir(), "image-variants-fixture-"))
  const root = tmpRoot
  const outDir = await writeFixtureProject(root, webFolder)
  marks = await startService("apps/server/test/reviews/marks/serve.ts")
  if (!isServeLine(marks.line)) throw new Error("unexpected mark service line")
  marksUrl = marks.line.url
  if (process.env["IMAGE_VARIANTS_FIXTURE_FAIL"] === "after-marks") {
    throw new Error("requested fixture startup failure")
  }

  execFileSync(
    process.execPath,
    [
      join(webFolder, "node_modules/vite/bin/vite.js"),
      "build",
      "--config",
      join(root, "vite.config.mts"),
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

  const index = Bun.file(join(outDir, "index.html"))
  const started = Bun.serve({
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
      "/fixture/refuse-save": {
        POST: async (request) => {
          try {
            const { reviewId, message, count } = readRefusal(await request.json())
            refusals.set(reviewId, { remaining: count, message })
            return new Response(null, { status: 204 })
          } catch {
            return new Response("unexpected refusal request", { status: 400 })
          }
        },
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
  server = started
  console.log(JSON.stringify({ url: started.url.origin }))
} catch (error) {
  await cleanup()
  throw error
}
