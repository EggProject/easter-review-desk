import { once } from "node:events"
import { watch } from "node:fs"
import { readdir } from "node:fs/promises"
import { Socket } from "node:net"
import { reviewsRoutes, uploadHeader } from "@easter-review-desk/http-contract/reviews/group"
import { base } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { Effect, Queue } from "effect"

export const video = { ...base, kind: "video", src: "clip.mp4" }

// Wait for the production multipart parser to allocate its own directory.
// A socket write alone does not establish that the server read the body.
export const holdUpload = Effect.fnUntraced(function* (url: URL, cookie: string, temporaryFolder: string) {
  const events = yield* Queue.unbounded<undefined>()
  yield* Effect.acquireRelease(
    Effect.sync(() => watch(temporaryFolder, () => { Queue.offerUnsafe(events, undefined) })),
    (watcher) => Effect.sync(() => { watcher.close() }),
  )
  const entries = Effect.promise(() => readdir(temporaryFolder))
  const socket = yield* Effect.acquireRelease(
    Effect.sync(() => new Socket()),
    (client) => Effect.sync(() => { client.destroy() }),
  )
  const closed = once(socket, "close").then(() => true, () => false)
  yield* Effect.promise(async () => {
    const connected = once(socket, "connect")
    socket.connect(Number(url.port), url.hostname)
    await connected
    socket.resume()
    socket.write([
      `POST ${reviewsRoutes.upload} HTTP/1.1`, `Host: ${url.host}`, `Origin: ${url.origin}`,
      `Cookie: ${cookie}`, `${uploadHeader.name}: ${uploadHeader.value}`,
      "Content-Type: multipart/form-data; boundary=unfinished", "Content-Length: 2500000", "",
      "--unfinished", 'Content-Disposition: form-data; name="meta"', "", JSON.stringify(video),
      "--unfinished", 'Content-Disposition: form-data; name="file"; filename="clip.mp4"',
      "Content-Type: video/mp4", "", "",
    ].join("\r\n"))
    socket.write(Buffer.alloc(184_000, 91))
  })
  const waitForDirectory = (present: boolean) => Effect.gen(function* () {
    while (((yield* entries).length > 0) !== present) yield* Queue.take(events)
  })
  yield* waitForDirectory(true)
  return {
    entries,
    closed: Effect.promise(() => closed),
    disconnect: Effect.sync(() => { socket.destroy() }).pipe(Effect.andThen(waitForDirectory(false))),
  }
})

export const openReader = Effect.fnUntraced(function* (response: Response) {
  const body = response.body
  if (body === null) return yield* Effect.die(new Error("Missing transfer body"))
  return yield* Effect.acquireRelease(
    Effect.sync(() => body.getReader()),
    (reader) => Effect.promise(() => reader.cancel().catch(() => undefined)),
  )
})
