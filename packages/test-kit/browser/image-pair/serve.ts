import { mediaPrefix } from "@easter-review-desk-mcp/contract/http/media/group"
import { eventsRoutes } from "@easter-review-desk-mcp/contract/http/events/group"
import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { receivePage } from "../../../../scripts/browser/receive-page.mts"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { config } from "../../src/config.ts"

function isServeLine(value: unknown): value is { url: string } {
  if (typeof value !== "object" || value === null) return false
  return Object.entries(value).some(
    ([key, field]) => key === "url" && typeof field === "string"
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

type RefusalReason = Refused["reason"]
const isRefusalReason = Schema.is(Refused.fields.reason)

let marksUrl = ""
const snapshot = await Bun.file(
  new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
).text()
const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

let pendingRefusal: { status: number; reason: RefusalReason | undefined } | undefined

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

async function handleMarkWrite(request: Request): Promise<Response> {
  if (pendingRefusal !== undefined) {
    const refusal = pendingRefusal
    pendingRefusal = undefined
    return refusal.reason === undefined
      ? new Response("not a refusal body", { status: refusal.status })
      : Response.json({ _tag: "Refused", reason: refusal.reason }, { status: refusal.status })
  }
  return proxy(request)
}

const savePath = new RegExp("^" + reviewsRoutes.saveMark.replace(":reviewId", "[^/]+") + "$", "u")
const shutdown = Promise.withResolvers<undefined>()
process.once("SIGTERM", () => { shutdown.resolve(undefined) })
process.once("SIGINT", () => { shutdown.resolve(undefined) })
const tmpRoot = await mkdtemp(join(tmpdir(), "image-pair-fixture-"))
let marks: StartedService | undefined
try {
  const outDir = await receivePage("image-pair", tmpRoot)
  marks = await startService("apps/server/test/reviews/marks/serve.ts")
  if (!isServeLine(marks.line)) throw new Error("unexpected mark service line")
  marksUrl = marks.line.url
  const index = Bun.file(join(outDir, "index.html"))
  const prototypeMedia = fileURLToPath(
    new URL("../../fixtures/prototype/media/", import.meta.url)
  )
  const server = Bun.serve({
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
      "/fixture/refuse-next-mark": {
        POST: async (request) => {
          const raw: unknown = await request.json()
          const status =
            isRecord(raw) && typeof raw.status === "number" ? raw.status : 409
          const unreadable = isRecord(raw) && raw.unreadable === true
          let reason: RefusalReason | undefined = "status"
          if (unreadable) {
            reason = undefined
          } else if (isRecord(raw) && raw.reason !== undefined) {
            if (!isRefusalReason(raw.reason)) {
              return new Response("unexpected refusal reason", { status: 400 })
            }
            reason = raw.reason
          }
          pendingRefusal = { status, reason }
          return Response.json({ ok: true })
        },
      },
      ...(await fileRoutes(join(outDir, "assets"), "/assets")),
      ...(await fileRoutes(prototypeMedia, mediaPrefix.slice(0, -1))),
    },
    fetch: (request) => {
      const url = new URL(request.url)
      if (
        request.method === "POST" &&
        savePath.test(url.pathname)
      ) {
        return handleMarkWrite(request)
      }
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
