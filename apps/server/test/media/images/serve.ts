import { storage } from "../../../src/config.ts"
import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer, ManagedRuntime, Result } from "effect"
import { ImageService } from "../../../src/media/images/service.ts"
import { MediaFinalizer } from "../../../src/storage/media.ts"
import { storeLayer } from "../../../src/storage/store.ts"
import type { PixelArea } from "../../../src/media/images/area.ts"
import { renderGridPng } from "./grid.ts"

const readNumber = (params: URLSearchParams, key: string): number | undefined => {
  const value = params.get(key)
  if (value === null || value.trim() === "") return undefined
  return Number(value)
}

const readArea = (params: URLSearchParams): PixelArea | undefined => {
  const left = readNumber(params, "left")
  const top = readNumber(params, "top")
  const width = readNumber(params, "width")
  const height = readNumber(params, "height")
  if (left === undefined || top === undefined || width === undefined || height === undefined) return undefined
  return { left, top, width, height }
}

const folder = await mkdtemp(join(tmpdir(), "review-desk-images-"))
const source = await renderGridPng()
// A shared SQLite client queues crop transactions without blocking the active writer.
const runtime = ManagedRuntime.make(Layer.mergeAll(
  ImageService.layer,
  storeLayer(folder),
  MediaFinalizer.layer,
).pipe(Layer.provideMerge(BunFileSystem.layer)))

const cropResponse = async (request: Request): Promise<Response> => {
  const area = readArea(new URL(request.url).searchParams)
  if (area === undefined) return new Response("The crop needs left, top, width and height", { status: 400 })
  const outcome = await runtime.runPromise(
    Effect.gen(function* () {
      const images = yield* ImageService
      return yield* images.crop(folder, source, area)
    }).pipe(Effect.result),
  )
  if (Result.isFailure(outcome)) return new Response(outcome.failure.message, { status: 400 })
  return new Response(Bun.file(join(folder, storage.media, outcome.success.name)), { headers: { "content-type": "image/png" } })
}

const server = Bun.serve({
  hostname: kit.fixtures.host,
  port: kit.fixtures.port,
  fetch(request) {
    const path = new URL(request.url).pathname
    if (path === "/source.png") return new Response(new Uint8Array(source), { headers: { "content-type": "image/png" } })
    if (path === "/crop") return cropResponse(request)
    return new Response("Not found", { status: 404 })
  },
})

const stop = async () => {
  await server.stop(true)
  await runtime.dispose()
  await rm(folder, { recursive: true, force: true })
  process.exit(0)
}

process.once("SIGINT", () => { void stop() })
process.once("SIGTERM", () => { void stop() })

console.log(JSON.stringify({ url: server.url.origin }))
