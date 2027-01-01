import { config as transportSettings } from "../../../../src/settings.ts"
import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { randomUUID } from "node:crypto"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { transfers } from "@easter-review-desk/hyper-transport/mcp/media/transfers"
import { withMarkPictures } from "@easter-review-desk/hyper-transport/mcp/media/download/mark-pictures"

const files = () => transfers(transportSettings.mcp, "http://" + kit.fixtures.host, randomUUID(), Date.now)

it.live("downloads the signed encoded submission picture without changing its key", () =>
  Effect.promise(async () => {
    const src = mediaPrefix + "sub-a%2F1.png"
    const bytes = Buffer.from([137, 80, 78, 71])
    const read = Object.assign((path: string) => {
      expect(path).toBe(src)
      return Promise.resolve(new Response(bytes))
    }, { files: files() })
    const picture = await withMarkPictures(read, (download) => download(src))
    expect(picture.bytes).toEqual(bytes)
    const response = await read.files.handle(new Request(picture.path), (request) => read(new URL(request.url).pathname))
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes)
  }))

it.live("rejects traversal, extra slashes and invalid picture keys before requesting them", () =>
  Effect.promise(async () => {
    const read = Object.assign(() => Promise.reject(new Error("Unexpected request")), { files: files() })
    for (const key of ["../outside.png", "sub-a%2F..%2F1.png", "sub-a%252F1.png", "sub-a%2F1.txt", "sub-a%2F0.png"]) {
      await expect(withMarkPictures(read, (download) => download(mediaPrefix + key))).rejects.toThrow("Invalid picture path")
    }
  }))

it.live("reports an empty media response with the source path and reason", () =>
  Effect.promise(async () => {
    const src = mediaPrefix + "empty.png"
    const read = Object.assign(() => Promise.resolve(new Response()), { files: files() })
    await expect(withMarkPictures(read, (download) => download(src)))
      .rejects.toThrow(`${src}: a kivágott kép nem olvasható. A kép üres.`)
  }))

it.live("rejects a picture stream that ends before its announced length", () =>
  Effect.promise(async () => {
    const src = mediaPrefix + "interrupted.png"
    const read = Object.assign(() => Promise.resolve(new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([137, 80]))
        controller.close()
      },
    }), { headers: { "content-length": "4" } })), { files: files() })
    await expect(withMarkPictures(read, (download) => download(src)))
      .rejects.toThrow(`${src}: a kivágott kép nem olvasható. A kép hiányos.`)
  }))
