import { config as settings, fixtureLogs, storage, storageLayer } from "../../../src/settings.ts"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { BunFileSystem } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { MediaApi, mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { member, picture, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { webIntake } from "../../reviews/intake/http.ts"
import { base, form, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { readState } from "../../reviews/intake/state.ts"
import { inIntakeStore } from "../../reviews/intake/store.ts"
import { makeFixtures } from "./fixtures.ts"

const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

const mediaRequest = Effect.fnUntraced(function* (folder: string) {
  const routes = HttpApiBuilder.layer(MediaApi).pipe(Layer.provideMerge(Layer.mergeAll(mediaHandlers(folder), HttpServer.layerServices, BunFileSystem.layer, storageLayer)))
  const web = yield* Effect.acquireRelease(Effect.sync(() => HttpRouter.toWebHandler(routes.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })), (server) => Effect.promise(() => server.dispose()))
  return (key: string, range?: string) => web.handler(new Request(`http://localhost/api/media/${key}`, { headers: range === undefined ? {} : { range } }))
})

const withFixture = <A, E, R>(use: (fixture: Awaited<Effect.Success<ReturnType<typeof makeFixtures>>>, request: (key: string, range?: string) => Promise<Response>, folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const fixture = yield* makeFixtures(folder)
    const request = yield* mediaRequest(folder)
    return yield* use(fixture, request, folder)
  }))

it.effect("serves every stored media file from an uploaded archive", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const intake = yield* webIntake
    const root = "agent-crop.png"
    const nested = "state-b/card.png"
    const archive = yield* zipFile(folder, [
      member(root, yield* picture(390, 11)),
      member(nested, yield* picture(390, 29)),
    ])
    const sides = [
      { id: "a", label: "Before", images: [{ path: root, width: 390, commit: "earlier-code" }] },
      { id: "b", label: "After", images: [{ path: nested, width: 390, commit: "later-code" }] },
    ] as const
    const { reviewId } = yield* upload(intake, form({ ...base, kind: "before-after", sides }, ["card.zip", archive]), "archive media")
    const { media } = yield* readState(reviewId)
    expect(media.files.map(({ path }) => path)).toEqual([root, nested])
    const request = yield* mediaRequest(folder)
    for (const { name, path, hash: storedHash } of media.files) {
      const response = yield* Effect.promise(() => request(encodeURIComponent(name)))
      expect(response.status, path).toBe(200)
      expect(hash(new Uint8Array(yield* Effect.promise(() => response.arrayBuffer()))), path).toBe(storedHash)
    }
  })))

it.effect("returns stored PNG and crop hashes and missing file answers", () => withFixture((fixture, request, folder) => Effect.gen(function* () {
  for (const sample of [fixture.png, fixture.crop]) {
    const response = yield* Effect.promise(() => request(sample.key))
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/octet-stream")
    expect(hash(new Uint8Array(yield* Effect.promise(() => response.arrayBuffer())))).toBe(hash(sample.bytes))
  }
  const fs = yield* FileSystem.FileSystem
  yield* fs.writeFile(join(folder, storage.media, ".staged.tmp"), fixture.png.bytes)
  yield* fs.symlink(join(folder, storage.media, fixture.png.key), join(folder, storage.media, "link"))
  for (const key of ["unknown", "%2Fsecret", ".staged.tmp", "%00", "link"]) {
    const response = yield* Effect.promise(() => request(key))
    expect(response.status).toBe(404)
    expect(yield* Effect.promise(() => response.json())).toEqual({ _tag: "NotFound" })
  }
}).pipe(Effect.provide(BunFileSystem.layer))))

it.effect("answers a traversal or folder key as missing", () => withFixture((fixture, request, folder) => Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  yield* fs.writeFile(join(folder, "secret.txt"), fixture.png.bytes)
  yield* fs.makeDirectory(join(folder, storage.media, "folder"))
  for (const key of ["..%2Fsecret.txt", "folder"]) {
    const response = yield* Effect.promise(() => request(key))
    expect(response.status).toBe(404)
    expect(yield* Effect.promise(() => response.json())).toEqual({ _tag: "NotFound" })
  }
}).pipe(Effect.provide(BunFileSystem.layer))))

it.effect("refuses invalid nested keys and a linked parent directory", () => withFixture((fixture, request, folder) => Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const directory = "a1b2c3d4-1234-4321-8765-123456789abc"
  const media = join(folder, storage.media)
  const outside = join(folder, "outside")
  yield* fs.makeDirectory(join(media, directory))
  yield* fs.makeDirectory(outside)
  yield* fs.writeFile(join(folder, "secret.txt"), fixture.png.bytes)
  yield* fs.writeFile(join(media, directory, ".hidden"), fixture.png.bytes)
  yield* fs.writeFile(join(media, directory, "name"), fixture.png.bytes)
  yield* fs.writeFile(join(outside, "name"), fixture.png.bytes)
  yield* fs.symlink(outside, join(media, "linked-folder"))
  for (const key of [
    `${directory}%2F..%2F..%2Fsecret.txt`,
    `${directory}%2F.hidden`,
    `${directory}%2F%2Fname`,
    `${directory}%2F.%2Fname`,
    directory,
    "linked-folder%2Fname",
  ]) {
    const response = yield* Effect.promise(() => request(key))
    expect(response.status, key).toBe(404)
    expect(yield* Effect.promise(() => response.json()), key).toEqual({ _tag: "NotFound" })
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
