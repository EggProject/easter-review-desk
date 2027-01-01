import { config as transportSettings, config } from "../../src/settings.ts"
import { randomUUID } from "node:crypto"
import { expect, it } from "@effect/vitest"
import { Clock, Effect, Schema } from "effect"
import { TestClock } from "effect/testing"
import { fileInfo, transfers } from "@easter-review-desk/hyper-transport/mcp/media/transfers"

it.effect("consumes signed uploads once and expires both transfer directions", () => Effect.gen(function* () {
  const clock = yield* Clock.Clock
  const files = transfers(transportSettings.mcp, "http://localhost", randomUUID(), () => clock.currentTimeMillisUnsafe())
  const session = randomUUID()
  const bytes = new Uint8Array([1, 2, 3])
  const info = { name: "a'b.png", type: "image/png", size: bytes.length }
  expect(Schema.is(fileInfo(transportSettings.mcp))({ ...info, size: config.mcp.maxBytes + 1 })).toBe(false)
  expect(Schema.is(fileInfo(transportSettings.mcp))({ ...info, type: "text/plain" })).toBe(false)
  const issue = () => Effect.promise(() => files.issue(info, session))
  const dispatch = (req: Request) => {
    expect(new URL(req.url).pathname).toBe("/api/media/crop.png")
    return Promise.resolve(new Response(bytes))
  }
  const put = (url: string, type = info.type, size = info.size) => Effect.promise(() => files.handle(new Request(url, {
    method: "PUT", headers: { "content-type": type, "content-length": String(size) }, body: bytes,
  }), dispatch))
  const get = (url: string) => Effect.promise(() => files.handle(new Request(url), dispatch))
  const { url, curl } = yield* issue()
  expect(curl).toContain(url)
  expect((yield* put(url + "bad")).status).toBe(403)
  expect((yield* put((yield* issue()).url, "text/plain")).status).toBe(403)
  expect((yield* put((yield* issue()).url, info.type, info.size + 1)).status).toBe(403)
  const uploaded = yield* put(url)
  expect(uploaded.status).toBe(200)
  expect((yield* put(url)).status).toBe(403)
  const { upload } = Schema.decodeUnknownSync(Schema.Struct({ upload: Schema.String }))(yield* Effect.promise(() => uploaded.json()))
  const file = files.take(upload, session)
  expect(yield* Effect.promise(() => file.bytes())).toEqual(bytes)
  expect(() => files.take(upload, session)).toThrow()
  const download = yield* Effect.promise(() => files.download("/api/media/crop.png"))
  const response = yield* get(download)
  expect(yield* Effect.promise(() => response.bytes())).toEqual(bytes)
  expect((yield* get(download + "bad")).status).toBe(403)
  const next = yield* issue()
  yield* TestClock.adjust(config.mcp.transferSeconds * 1000)
  expect((yield* get(download)).status).toBe(403)
  expect((yield* put(next.url)).status).toBe(403)
}))

it.effect("passes an aborted download's signal only to its own internal request", () => Effect.gen(function* () {
  const clock = yield* Clock.Clock
  const files = transfers(transportSettings.mcp, "http://localhost", randomUUID(), () => clock.currentTimeMillisUnsafe())
  const download = yield* Effect.promise(() => files.download("/api/media/crop.png"))
  const finish = Promise.withResolvers<undefined>()
  const start = () => {
    const client = new AbortController()
    const forwarded = Promise.withResolvers<Request>()
    const request = new Request(download, { headers: { "x-client": "external" }, signal: client.signal })
    const pending = files.handle(request, async (internal) => {
      forwarded.resolve(internal)
      await finish.promise
      return new Response("picture")
    })
    return { client, forwarded: forwarded.promise, pending }
  }
  const first = start()
  const second = start()
  const [cancelled, active] = yield* Effect.promise(() => Promise.all([first.forwarded, second.forwarded]))
  const initiallyLive = !cancelled.signal.aborted && !active.signal.aborted
  first.client.abort()
  finish.resolve(undefined)
  const [, response] = yield* Effect.promise(() => Promise.all([first.pending, second.pending]))
  expect(initiallyLive).toBe(true)
  expect(cancelled.url).toBe("http://localhost/api/media/crop.png")
  expect(cancelled.headers.has("x-client")).toBe(false)
  expect(cancelled.signal.aborted).toBe(true)
  expect(active.signal.aborted).toBe(false)
  expect(response.status).toBe(200)
  expect(yield* Effect.promise(() => response.text())).toBe("picture")
}))
