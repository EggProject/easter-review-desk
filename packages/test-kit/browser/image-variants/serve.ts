import { receivePage } from "../../../../scripts/browser/receive-page.mts"
import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { eventsRoutes } from "@easter-review-desk-mcp/contract/http/events/group"
import { mediaPrefix } from "@easter-review-desk-mcp/contract/http/media/group"
import { config } from "../../src/config.ts"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { startService, type StartedService } from "../../src/browser/service.ts"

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

type RefusalKind = "save" | "delete"

type RefusalReason = Refused["reason"]
const isRefusalReason = Schema.is(Refused.fields.reason)

interface Refusal {
  remaining: number
  readonly reason: RefusalReason
}

const refusals = new Map<string, Refusal>()

function refusalKey(kind: RefusalKind, reviewId: string): string {
  return `${kind}:${reviewId}`
}

function readRefusal(value: unknown): {
  reviewId: string
  reason: RefusalReason
  count: number
} {
  if (typeof value !== "object" || value === null)
    throw new Error("unexpected refusal request")
  const field = (name: string): unknown =>
    Object.entries(value).find(([key]) => key === name)?.[1]
  const reviewId = field("reviewId")
  const reason = field("reason")
  const count = field("count")
  if (
    typeof reviewId !== "string" ||
    reviewId === "" ||
    !isRefusalReason(reason) ||
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 1
  )
    throw new Error("unexpected refusal request")
  return { reviewId, reason, count }
}

function registerRefusal(kind: RefusalKind) {
  return async (request: Request): Promise<Response> => {
    try {
      const { reviewId, reason, count } = readRefusal(await request.json())
      refusals.set(refusalKey(kind, reviewId), { remaining: count, reason })
      return new Response(null, { status: 204 })
    } catch {
      return new Response("unexpected refusal request", { status: 400 })
    }
  }
}

function takeRefusal(kind: RefusalKind, reviewId: string): Response | undefined {
  const key = refusalKey(kind, reviewId)
  const refusal = refusals.get(key)
  if (refusal === undefined || refusal.remaining <= 0) return undefined
  refusal.remaining -= 1
  if (refusal.remaining === 0) refusals.delete(key)
  return Response.json(
    { _tag: "Refused", reason: refusal.reason },
    { status: 409 }
  )
}

const savePath = new RegExp("^" + reviewsRoutes.saveMark.replace(":reviewId", "([^/]+)") + "$", "u")
const deletePath = new RegExp(
  "^" + reviewsRoutes.marker.replace(":reviewId", "([^/]+)").replace(":markerId", "[^/]+") + "$", "u"
)
let marksUrl = ""

function refusedRequest(request: Request, url: URL): Response | undefined {
  if (request.method === "POST") {
    const match = savePath.exec(url.pathname)
    if (match?.[1] !== undefined) {
      return takeRefusal("save", decodeURIComponent(match[1]))
    }
  }
  if (request.method === "DELETE") {
    const match = deletePath.exec(url.pathname)
    if (match?.[1] !== undefined) {
      return takeRefusal("delete", decodeURIComponent(match[1]))
    }
  }
  return undefined
}

async function proxy(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const refused = refusedRequest(request, url)
  if (refused !== undefined) return refused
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
  const outDir = await receivePage("image-variants", root)
  marks = await startService("apps/server/test/reviews/marks/serve.ts")
  if (!isServeLine(marks.line)) throw new Error("unexpected mark service line")
  marksUrl = marks.line.url
  if (process.env["IMAGE_VARIANTS_FIXTURE_FAIL"] === "after-marks") {
    throw new Error("requested fixture startup failure")
  }

  const snapshot = await Bun.file(
    new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
  ).text()
  const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
  const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

  const index = Bun.file(join(outDir, "index.html"))
  const started = Bun.serve({
    hostname: config.fixtures.host,
    port: config.fixtures.port,
    routes: {
      "/": { GET: () => new Response(index) },
      "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
      [eventsRoutes.stream]: {
        GET: () =>
          new Response(event, {
            headers: { "content-type": "text/event-stream" },
          }),
      },
      "/fixture/snapshot": {
        GET: () => new Response(snapshotEvent, {
          headers: { "content-type": "application/json" },
        }),
      },
      "/fixture/refuse-save": {
        POST: registerRefusal("save"),
      },
      "/fixture/refuse-delete": {
        POST: registerRefusal("delete"),
      },
      ...(await fileRoutes(join(outDir, "assets"), "/assets")),
      ...(await fileRoutes(
        fileURLToPath(new URL("../../fixtures/prototype/media/", import.meta.url)),
        mediaPrefix.slice(0, -1)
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
