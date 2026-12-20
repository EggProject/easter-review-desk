import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { staticRoutes } from "../../../../scripts/browser/assets.ts"
import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { eventsRoutes } from "@easter-review-desk-mcp/contract/http/events/group"
import { mediaPrefix, mediaRoutes } from "@easter-review-desk-mcp/contract/http/media/group"
import { suite } from "./config.ts"
import { config } from "../../src/config.ts"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { startService } from "../../src/browser/service.ts"

const savePath = new RegExp("^" + reviewsRoutes.saveMark.replace(":reviewId", "[^/]+") + "$", "u")
const shutdown = Promise.withResolvers<undefined>()
process.once("SIGTERM", () => { shutdown.resolve(undefined) })
process.once("SIGINT", () => { shutdown.resolve(undefined) })
const tmpRoot = await mkdtemp(join(tmpdir(), "video-marks-fixture-"))
let marks: Awaited<ReturnType<typeof startService>> | undefined


function isServeLine(value: unknown): value is { url: string } {
  if (typeof value !== "object" || value === null) return false
  return Object.entries(value).some(
    ([key, field]) => key === "url" && typeof field === "string"
  )
}

let marksUrl = ""

const recordingPath = fileURLToPath(
  new URL("../../fixtures/prototype/media/recording.mp4", import.meta.url)
)

interface MediaHold {
  readonly prefix: number
  readonly released: Promise<void>
  release: () => void
}

let mediaHold: MediaHold | undefined

function armMediaHold(prefix: number): void {
  let release: () => void = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  mediaHold = { prefix, released, release }
}

function releaseMedia(): void {
  const hold = mediaHold
  if (hold === undefined) return
  mediaHold = undefined
  hold.release()
}

function mdatOffset(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder()
  let offset = 0
  while (offset + 8 <= bytes.length) {
    const size = view.getUint32(offset)
    const type = decoder.decode(bytes.subarray(offset + 4, offset + 8))
    if (type === "mdat") return offset
    if (size < 8) break
    offset += size
  }
  throw new Error("the recording has no mdat box")
}

function shiftChunkOffsets(bytes: Uint8Array, limit: number, delta: number): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let index = 0; index + 12 <= limit; index += 1) {
    if (
      bytes[index] !== 0x73 ||
      bytes[index + 1] !== 0x74 ||
      bytes[index + 2] !== 0x63 ||
      bytes[index + 3] !== 0x6f
    ) {
      continue
    }
    const count = view.getUint32(index + 8)
    for (let k = 0; k < count; k += 1) {
      const entry = index + 12 + 4 * k
      view.setUint32(entry, view.getUint32(entry) + delta)
    }
  }
}

/**
 * Chromium reads a streamed recording in two 32 KiB chunks before it parses it, so a
 * free box before the media data keeps the target frame past the first delivery window.
 */
async function holdRecordingResponse(hold: MediaHold): Promise<Response> {
  const original = new Uint8Array(await Bun.file(recordingPath).arrayBuffer())
  const padding = suite.paddingBytes
  const mdat = mdatOffset(original)
  const bytes = new Uint8Array(original.length + padding)
  bytes.set(original.subarray(0, mdat), 0)
  new DataView(bytes.buffer).setUint32(mdat, padding)
  bytes.set(new TextEncoder().encode("free"), mdat + 4)
  bytes.set(original.subarray(mdat), mdat + padding)
  shiftChunkOffsets(bytes, mdat, padding)
  const prefix = Math.min(bytes.length, hold.prefix)
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(bytes.subarray(0, prefix))
      await hold.released
      controller.enqueue(bytes.subarray(prefix))
      controller.close()
    },
  })
  return new Response(stream, {
    status: 206,
    headers: {
      "accept-ranges": "bytes",
      "content-type": "video/mp4",
      "content-length": String(bytes.length),
      "content-range": `bytes 0-${String(bytes.length - 1)}/${String(bytes.length)}`,
    },
  })
}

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

type RefusalReason = Refused["reason"]
const isRefusalReason = Schema.is(Refused.fields.reason)

function readRefusalReason(value: unknown): RefusalReason | undefined {
  if (typeof value !== "object" || value === null) return undefined
  const reason: unknown = Object.entries(value).find(
    ([key]) => key === "reason"
  )?.[1]
  return isRefusalReason(reason) ? reason : undefined
}

function readPrefix(value: unknown): number | undefined {
  if (typeof value !== "object" || value === null) return undefined
  const prefix: unknown = Object.entries(value).find(
    ([key]) => key === "prefix"
  )?.[1]
  return typeof prefix === "number" && Number.isInteger(prefix) && prefix >= 0
    ? prefix
    : undefined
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

try {
  marks = await startService("apps/server/test/reviews/marks/serve.ts")
  if (!isServeLine(marks.line)) throw new Error("unexpected mark service line")
  marksUrl = marks.line.url
  const snapshot = await Bun.file(
    new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
  ).text()
  const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
  const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`
  const server = Bun.serve({
    hostname: config.fixtures.host,
    port: config.fixtures.port,
    routes: {
      ...staticRoutes("video-marks"),
      "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
      [eventsRoutes.stream]: {
        GET: () =>
          new Response(event, {
            headers: { "content-type": "text/event-stream" },
          }),
      },
      [mediaRoutes.read.replace(":key", "recording.mp4")]: {
        GET: serveRecording,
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
      "/fixture/hold-media": {
        POST: async (request) => {
          const raw: unknown = await request.json()
          const prefix = readPrefix(raw)
          if (prefix === undefined) return new Response(null, { status: 400 })
          armMediaHold(prefix)
          return new Response(null, { status: 204 })
        },
      },
      "/fixture/release-media": {
        POST: () => {
          releaseMedia()
          return new Response(null, { status: 204 })
        },
      },
    },
    fetch: (request) => {
      const url = new URL(request.url)
      if (
        request.method === "POST" &&
        savePath.test(url.pathname)
      ) {
        return saveMark(request)
      }
      if (
        request.method === "GET" &&
        url.pathname.startsWith(mediaPrefix) &&
        mediaHold !== undefined
      ) {
        return holdRecordingResponse(mediaHold)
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
    releaseMedia()
    await server.stop()
  }
} finally {
  try {
    await marks?.stop()
  } finally {
    await rm(tmpRoot, { recursive: true, force: true })
  }
}
