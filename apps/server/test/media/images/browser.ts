import { readArea, serveImages } from "@easter-review-desk/test-fixtures/server/media/images/serve"
import { storage } from "../../../src/settings.ts"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer, ManagedRuntime, Result } from "effect"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { testStore } from "../../storage/test-store.ts"
import { renderGridPng } from "./grid.ts"

const folder = await mkdtemp(join(tmpdir(), "review-desk-images-"))
const source = await renderGridPng()
// A shared PostgreSQL client queues crop transactions without blocking the active writer.
const runtime = ManagedRuntime.make(Layer.mergeAll(
  ImageService.layer,
  testStore(folder),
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

const server = serveImages(source, cropResponse)

const stop = async () => {
  await server.stop(true)
  await runtime.dispose()
  await rm(folder, { recursive: true, force: true })
  process.exit(0)
}

process.once("SIGINT", () => { void stop() })
process.once("SIGTERM", () => { void stop() })

console.log(JSON.stringify({ url: server.url.origin }))
