import { config as settings, fixtureLogs, storage, storageLayer } from "../../../src/settings.ts"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { BunFileSystem } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Deferred, Effect, FileSystem, Layer, PlatformError, Result, Scope } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { StorageSettings } from "@easter-review-desk/storage/settings"
import { MediaApi, mediaHandlers } from "@easter-review-desk/hyper-transport/http/media/handler"
import { member, picture, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { webIntake } from "../../reviews/intake/http.ts"
import { base, form, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { readState } from "../../reviews/intake/state.ts"
import { inIntakeStore } from "../../reviews/intake/store.ts"
import { makeFixtures } from "./fixtures.ts"

const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

const mediaRequest = Effect.fnUntraced(function* (
  folder: string, fileSystem: Layer.Layer<FileSystem.FileSystem> = BunFileSystem.layer,
  configuration: Layer.Layer<StorageSettings> = storageLayer,
) {
  const routes = HttpApiBuilder.layer(MediaApi).pipe(Layer.provideMerge(Layer.mergeAll(mediaHandlers(folder), HttpServer.layerServices, fileSystem, configuration)))
  const web = yield* Effect.acquireRelease(Effect.sync(() => HttpRouter.toWebHandler(routes.pipe(Layer.provideMerge(fixtureLogs)), { disableLogger: settings.tests.disableLogger })), (server) => Effect.promise(() => server.dispose()))
  return (key: string, range?: string, signal?: AbortSignal) => web.handler(new Request(`http://localhost/api/media/${key}`, {
    headers: range === undefined ? {} : { range },
    ...(signal === undefined ? {} : { signal }),
  }))
})

const withFixture = <A, E, R>(use: (fixture: Awaited<Effect.Success<ReturnType<typeof makeFixtures>>>, request: (key: string, range?: string) => Promise<Response>, folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const fixture = yield* makeFixtures(folder)
    const request = yield* mediaRequest(folder)
    return yield* use(fixture, request, folder)
  }))

type ControlledRead = (
  file: FileSystem.File,
  buffer: Uint8Array,
  options: FileSystem.File.ReadOptions | undefined,
  call: number,
) => Effect.Effect<number, PlatformError.PlatformError>

const controlledFileSystem = Effect.fnUntraced(function* (base: FileSystem.FileSystem, performRead: ControlledRead) {
  const closed = yield* Deferred.make<undefined>()
  const reads: Array<{ readonly position: number; readonly length: number }> = []
  const closedPaths: Array<string> = []
  const service: FileSystem.FileSystem = {
    ...base,
    open: (path, options) => Effect.gen(function* () {
      const scope = yield* Effect.acquireRelease(Scope.make(), (scope, exit) => Scope.close(scope, exit).pipe(
        Effect.tap(() => Effect.sync(() => { closedPaths.push(path) })),
        Effect.tap(() => Deferred.succeed(closed, undefined)),
        Effect.asVoid,
      ))
      const file = yield* Scope.provide(scope)(base.open(path, options))
      const wrapped: FileSystem.File = {
        [FileSystem.FileTypeId]: FileSystem.FileTypeId,
        get stat() { return file.stat },
        get sync() { return file.sync },
        read: (buffer, readOptions) => {
          const call = reads.length
          const position = readOptions?.position === undefined ? 0 : Number(readOptions.position)
          reads.push({ position, length: buffer.length })
          return performRead(file, buffer, readOptions, call)
        },
        readAlloc: (size, readOptions) => file.readAlloc(size, readOptions),
        seek: (offset, from) => file.seek(offset, from),
        truncate: (length) => file.truncate(length),
        write: (buffer) => file.write(buffer),
        writeAll: (buffer) => file.writeAll(buffer),
      }
      return wrapped
    }),
  }
  return { service, reads, closedPaths, closed }
})

const responseReader = (response: Response) => {
  if (response.body === null) throw new Error("Expected a response body")
  return response.body.getReader()
}

const writeMediaFile = Effect.fnUntraced(function* (folder: string, key: string, bytes: Uint8Array) {
  const fs = yield* FileSystem.FileSystem
  yield* fs.makeDirectory(join(folder, storage.media), { recursive: true })
  const path = join(folder, storage.media, key)
  yield* fs.writeFile(path, bytes)
  return path
})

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

it.effect("returns the whole recording for a full file request and a full length range", () => withFixture((fixture, request) => Effect.gen(function* () {
  const { bytes, key } = fixture.video
  const size = bytes.length
  const whole = yield* Effect.promise(() => request(key))
  expect(whole.status).toBe(200)
  expect(whole.headers.get("content-length")).toBe(String(bytes.length))
  expect(whole.headers.get("content-type")).toBe("application/octet-stream")
  expect(new Uint8Array(yield* Effect.promise(() => whole.arrayBuffer()))).toEqual(bytes)
  for (const value of ["bytes=0-", `bytes=0-${String(size - 1)}`, `bytes=0-${String(size + 10)}`]) {
    const response = yield* Effect.promise(() => request(key, value))
    expect(response.status, value).toBe(206)
    expect(response.headers.get("content-type"), value).toBe("application/octet-stream")
    expect(response.headers.get("content-range"), value).toBe(`bytes 0-${String(size - 1)}/${String(size)}`)
    expect(new Uint8Array(yield* Effect.promise(() => response.arrayBuffer())), value).toEqual(bytes)
  }
})))

it.effect("serves the four bytes of a short clip and its exact range", () => Effect.scoped(Effect.gen(function* () {
  const folder = yield* tempFolder
  const bytes = new TextEncoder().encode("clip")
  yield* writeMediaFile(folder, "clip.mp4", bytes)
  const request = yield* mediaRequest(folder)
  const whole = yield* Effect.promise(() => request("clip.mp4"))
  expect(whole.status).toBe(200)
  expect(whole.headers.get("content-length")).toBe(String(bytes.length))
  expect(whole.headers.get("content-type")).toBe("application/octet-stream")
  expect(new Uint8Array(yield* Effect.promise(() => whole.arrayBuffer()))).toEqual(bytes)
  const full = yield* Effect.promise(() => request("clip.mp4", "bytes=0-3"))
  expect(full.status).toBe(206)
  expect(full.headers.get("content-type")).toBe("application/octet-stream")
  expect(full.headers.get("content-range")).toBe("bytes 0-3/4")
  expect(new Uint8Array(yield* Effect.promise(() => full.arrayBuffer()))).toEqual(bytes)
  const middle = yield* Effect.promise(() => request("clip.mp4", "bytes=1-2"))
  expect(middle.status).toBe(206)
  expect(middle.headers.get("content-length")).toBe("2")
  expect(middle.headers.get("content-range")).toBe("bytes 1-2/4")
  expect(new Uint8Array(yield* Effect.promise(() => middle.arrayBuffer()))).toEqual(bytes.subarray(1, 3))
  const last = yield* Effect.promise(() => request("clip.mp4", "bytes=3-"))
  expect(last.status).toBe(206)
  expect(last.headers.get("content-range")).toBe("bytes 3-3/4")
  expect(new Uint8Array(yield* Effect.promise(() => last.arrayBuffer()))).toEqual(bytes.subarray(3))
  const past = yield* Effect.promise(() => request("clip.mp4", "bytes=5-6"))
  expect(past.status).toBe(416)
  expect(yield* Effect.promise(() => past.json())).toEqual({ _tag: "RangeNotSatisfiable", size: 4 })
}).pipe(Effect.provide(BunFileSystem.layer))))

it.effect("keeps the opened media reader until the last byte and closes it after the body ends", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const bytes = Uint8Array.from({ length: 8320 }, (_value, index) => index % 251)
    const path = yield* writeMediaFile(folder, "clip.mp4", bytes)
    const base = yield* FileSystem.FileSystem
    const readStarted = yield* Deferred.make<undefined>()
    const releaseRead = yield* Deferred.make<undefined>()
    const controlled = yield* controlledFileSystem(base, (file, buffer, options, call) => {
      const target = buffer.subarray(0, Math.min(buffer.length, 4096))
      return call === 0
        ? Deferred.succeed(readStarted, undefined).pipe(
            Effect.andThen(Deferred.await(releaseRead)),
            Effect.andThen(file.read(target, options)),
          )
        : file.read(target, options)
    })
    const mediaReadBytes = 5000
    const request = yield* mediaRequest(folder, Layer.succeed(FileSystem.FileSystem, controlled.service),
      Layer.succeed(StorageSettings, { ...settings, mediaReadBytes }))
    const response = yield* Effect.promise(() => request("clip.mp4"))
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/octet-stream")
    const reader = responseReader(response)
    const firstRead = reader.read()
    yield* Deferred.await(readStarted)
    expect(controlled.closedPaths).toStrictEqual([])
    yield* Deferred.succeed(releaseRead, undefined)
    const first = yield* Effect.promise(() => firstRead)
    expect(first.done).toBe(false)
    if (first.done) throw new Error("Expected the first media chunk")
    const chunks: Array<Uint8Array> = [first.value]
    expect(controlled.closedPaths).toStrictEqual([])
    for (;;) {
      const part = yield* Effect.promise(() => reader.read())
      if (part.done) break
      chunks.push(part.value)
    }
    expect(new Uint8Array(Buffer.concat(chunks))).toEqual(bytes)
    yield* Deferred.await(controlled.closed)
    expect(controlled.closedPaths).toStrictEqual([path])
    expect(controlled.reads.length).toBeGreaterThan(1)
    expect(controlled.reads[0]).toEqual({ position: 0, length: mediaReadBytes })
    for (const { position, length } of controlled.reads) expect(length).toBe(Math.min(mediaReadBytes, bytes.length - position))
    expect(controlled.reads.at(-1)?.position).toBeLessThan(bytes.length)
  })).pipe(Effect.provide(BunFileSystem.layer)))

it.effect("releases the opened media reader when the request is aborted during a pending read", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const bytes = Uint8Array.from({ length: 256 }, (_value, index) => index)
    const path = yield* writeMediaFile(folder, "clip.mp4", bytes)
    const base = yield* FileSystem.FileSystem
    const readStarted = yield* Deferred.make<undefined>()
    const releaseRead = yield* Deferred.make<undefined>()
    const controller = new AbortController()
    const controlled = yield* controlledFileSystem(base, (file, buffer, options, call) =>
      call === 0
        ? Deferred.succeed(readStarted, undefined).pipe(
            Effect.andThen(Deferred.await(releaseRead)),
            Effect.andThen(file.read(buffer, options)),
          )
        : file.read(buffer, options))
    const request = yield* mediaRequest(folder, Layer.succeed(FileSystem.FileSystem, controlled.service))
    const response = yield* Effect.promise(() => request("clip.mp4", undefined, controller.signal))
    const reader = responseReader(response)
    const pendingRead = reader.read().catch(() => undefined)
    yield* Deferred.await(readStarted)
    expect(controlled.closedPaths).toStrictEqual([])
    controller.abort()
    yield* Deferred.await(controlled.closed)
    const part = yield* Effect.promise(() => pendingRead)
    expect(part?.value).toBeUndefined()
    expect(controlled.closedPaths).toStrictEqual([path])
    expect(controlled.reads).toHaveLength(1)
  })).pipe(Effect.provide(BunFileSystem.layer)))

it.effect("stops reading and releases the opened media reader when the client cancels after a partial transfer", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const bytes = Uint8Array.from({ length: 8320 }, (_value, index) => index % 251)
    const path = yield* writeMediaFile(folder, "clip.mp4", bytes)
    const base = yield* FileSystem.FileSystem
    const releaseRest = yield* Deferred.make<undefined>()
    let resumed = false
    const controlled = yield* controlledFileSystem(base, (file, buffer, options, call) => {
      if (call === 0) return file.read(buffer.subarray(0, Math.min(buffer.length, 1024)), options)
      return Deferred.await(releaseRest).pipe(
        Effect.tap(() => Effect.sync(() => { resumed = true })),
        Effect.andThen(file.read(buffer, options)),
      )
    })
    const request = yield* mediaRequest(folder, Layer.succeed(FileSystem.FileSystem, controlled.service))
    const response = yield* Effect.promise(() => request("clip.mp4"))
    const reader = responseReader(response)
    const first = yield* Effect.promise(() => reader.read())
    expect(first.done).toBe(false)
    if (first.done) throw new Error("Expected the first media chunk")
    expect(first.value.length).toBeGreaterThan(0)
    expect(first.value.length).toBeLessThan(bytes.length)
    expect(first.value).toEqual(bytes.subarray(0, first.value.length))
    const readsAtCancel = controlled.reads.length
    yield* Effect.promise(() => reader.cancel())
    yield* Deferred.await(controlled.closed)
    yield* Deferred.succeed(releaseRest, undefined)
    expect(resumed).toBe(false)
    expect(controlled.reads).toHaveLength(readsAtCancel)
    expect(controlled.closedPaths).toStrictEqual([path])
  })).pipe(Effect.provide(BunFileSystem.layer)))

it.effect("closes the opened media reader when a read fails", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const bytes = Uint8Array.from({ length: 256 }, (_value, index) => index)
    const path = yield* writeMediaFile(folder, "clip.mp4", bytes)
    const base = yield* FileSystem.FileSystem
    const failure = PlatformError.systemError({ _tag: "PermissionDenied", module: "FileSystem", method: "read" })
    const controlled = yield* controlledFileSystem(base, () => Effect.fail(failure))
    const request = yield* mediaRequest(folder, Layer.succeed(FileSystem.FileSystem, controlled.service))
    const response = yield* Effect.promise(() => request("clip.mp4"))
    expect(response.status).toBe(200)
    const body = yield* Effect.result(Effect.tryPromise({
      try: () => response.arrayBuffer(),
      catch: (error) => error,
    }))
    expect(Result.isFailure(body)).toBe(true)
    yield* Deferred.await(controlled.closed)
    expect(controlled.closedPaths).toStrictEqual([path])
    expect(controlled.reads).toHaveLength(1)
  })).pipe(Effect.provide(BunFileSystem.layer)))
