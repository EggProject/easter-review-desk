import { createHash } from "node:crypto"
import { join } from "node:path"
import { BunFileSystem } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { MediaApi, mediaHandlers } from "../../../src/http/media/handler.ts"
import { makeFixtures } from "./fixtures.ts"

const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

const withFixture = <A, E, R>(use: (fixture: Awaited<Effect.Success<ReturnType<typeof makeFixtures>>>, request: (key: string, range?: string) => Promise<Response>, folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const fixture = yield* makeFixtures(folder)
    const routes = HttpApiBuilder.layer(MediaApi).pipe(Layer.provideMerge(Layer.mergeAll(mediaHandlers(folder), HttpServer.layerServices, BunFileSystem.layer)))
    const web = yield* Effect.acquireRelease(Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true })), (server) => Effect.promise(() => server.dispose()))
    const request = (key: string, range?: string) => web.handler(new Request(`http://localhost/api/media/${key}`, { headers: range === undefined ? {} : { range } }))
    return yield* use(fixture, request, folder)
  }))

it.effect("returns stored PNG and crop hashes and missing file answers", () => withFixture((fixture, request, folder) => Effect.gen(function* () {
  for (const sample of [fixture.png, fixture.crop]) {
    const response = yield* Effect.promise(() => request(sample.key))
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/octet-stream")
    expect(hash(new Uint8Array(yield* Effect.promise(() => response.arrayBuffer())))).toBe(hash(sample.bytes))
  }
  const fs = yield* FileSystem.FileSystem
  yield* fs.writeFile(join(folder, "media", ".staged.tmp"), fixture.png.bytes)
  yield* fs.symlink(join(folder, "media", fixture.png.key), join(folder, "media", "link"))
  for (const key of ["unknown", "%2Fsecret", ".staged.tmp", "%00", "link"]) {
    const response = yield* Effect.promise(() => request(key))
    expect(response.status).toBe(404)
    expect(yield* Effect.promise(() => response.json())).toEqual({ _tag: "NotFound" })
  }
}).pipe(Effect.provide(BunFileSystem.layer))))

it.effect("answers a traversal or folder key as missing", () => withFixture((fixture, request, folder) => Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  yield* fs.writeFile(join(folder, "secret.txt"), fixture.png.bytes)
  yield* fs.makeDirectory(join(folder, "media", "folder"))
  for (const key of ["..%2Fsecret.txt", "folder"]) {
    const response = yield* Effect.promise(() => request(key))
    expect(response.status).toBe(404)
    expect(yield* Effect.promise(() => response.json())).toEqual({ _tag: "NotFound" })
  }
}).pipe(Effect.provide(BunFileSystem.layer))))

it.effect("returns the first ten recording bytes with an inclusive content range", () => withFixture((fixture, request) => Effect.gen(function* () {
  const response = yield* Effect.promise(() => request(fixture.video.key, "bytes=0-9"))
  expect(response.status).toBe(206)
  expect(response.headers.get("content-range")).toBe(`bytes 0-9/${String(fixture.video.bytes.length)}`)
  expect(new Uint8Array(yield* Effect.promise(() => response.arrayBuffer()))).toEqual(fixture.video.bytes.subarray(0, 10))
})))

it.effect("returns 416 when the range starts after the recording", () => withFixture((fixture, request) => Effect.gen(function* () {
  const response = yield* Effect.promise(() => request(fixture.video.key, `bytes=${String(fixture.video.bytes.length)}-`))
  expect(response.status).toBe(416)
  expect(yield* Effect.promise(() => response.json())).toEqual({ _tag: "RangeNotSatisfiable", size: fixture.video.bytes.length })
})))

it.effect("serves open ended and clipped ranges and ignores unsupported ranges", () => withFixture((fixture, request) => Effect.gen(function* () {
  for (const value of ["bytes=10-", `bytes=10-${String(fixture.video.bytes.length + 10)}`]) {
    const response = yield* Effect.promise(() => request(fixture.video.key, value))
    expect(response.status).toBe(206)
    expect(response.headers.get("content-range")).toBe(`bytes 10-${String(fixture.video.bytes.length - 1)}/${String(fixture.video.bytes.length)}`)
    expect(new Uint8Array(yield* Effect.promise(() => response.arrayBuffer()))).toEqual(fixture.video.bytes.subarray(10))
  }
  for (const value of ["bytes=-10", "bytes=0-1,4-5", "items=0-1", "bytes=5-3"]) {
    const response = yield* Effect.promise(() => request(fixture.video.key, value))
    expect(response.status).toBe(200)
    expect(hash(new Uint8Array(yield* Effect.promise(() => response.arrayBuffer())))).toBe(hash(fixture.video.bytes))
  }
})))
