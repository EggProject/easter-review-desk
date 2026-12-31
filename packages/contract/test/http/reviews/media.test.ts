import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect, Layer, Schema } from "effect"
import { HttpServer } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiError, HttpApiSchema, HttpApiTest } from "effect/http-api"
import { MediaGroup } from "@easter-review-desk/http-contract/media/group"
import { RangeFileResponse, RangeNotSatisfiable, WholeFileResponse } from "@easter-review-desk/http-contract/media/responses"

const recorded: unknown = JSON.parse(readFileSync(new URL("./samples.json", import.meta.url), "utf8"))
const Media = Schema.Struct({
  whole: Schema.Array(Schema.Number),
  range: Schema.Array(Schema.Number),
  contentRange: Schema.String,
})
const media = Schema.decodeUnknownSync(Schema.Struct({ media: Media }))(recorded).media
const bytes = Uint8Array.from(media.whole)
const rangeBytes = Uint8Array.from(media.range)

const Api = HttpApi.make("review-desk").add(MediaGroup)

const Handlers = HttpApiBuilder.group(Api, "media", (handlers) =>
  handlers.handle("read", ({ headers, params }) => {
    if (params.key === "missing") return Effect.fail(new HttpApiError.NotFound())
    if (headers.range === undefined) return Effect.succeed(bytes)
    if (headers.range === "bytes=0-3") {
      return Effect.succeed(HttpApiSchema.withHeaders({
        body: rangeBytes,
        headers: { "content-range": media.contentRange },
      }))
    }
    return Effect.fail(new RangeNotSatisfiable({ size: bytes.length }))
  }))

const TestLayer = Layer.mergeAll(Handlers, HttpServer.layerServices)
const makeClient = HttpApiTest.groups(Api, ["media"])

export const isRangeValue = (value: unknown): value is typeof RangeFileResponse.Type =>
  typeof value === "object" && value !== null && HttpApiSchema.WithHeadersValueTypeId in value

it.effect("reads the whole file with the declared binary content type", () =>
  Effect.gen(function*() {
    const client = yield* makeClient
    const [value, response] = yield* client.media.read({
      params: { key: "shot-a-390.png" },
      headers: {},
      responseMode: "decoded-and-response",
    })
    expect(response.status).toBe(200)
    expect(response.headers["content-type"]).toBe("application/octet-stream")
    expect(Array.from(Schema.decodeUnknownSync(WholeFileResponse)(value))).toStrictEqual(media.whole)
  }).pipe(Effect.provide(TestLayer)))

it.effect("answers a missing file with the declared 404 error", () =>
  Effect.gen(function*() {
    const client = yield* makeClient
    const request = { params: { key: "missing" }, headers: {} }
    const response = yield* client.media.read({ ...request, responseMode: "response-only" })
    expect(response.status).toBe(404)
    const error = yield* client.media.read(request).pipe(Effect.flip)
    expect(error).toBeInstanceOf(HttpApiError.NotFound)
  }).pipe(Effect.provide(TestLayer)))

it.effect("reads the 206 range with the Content-Range header", () =>
  Effect.gen(function*() {
    const client = yield* makeClient
    const [value, response] = yield* client.media.read({
      params: { key: "shot-a-390.png" },
      headers: { range: "bytes=0-3" },
      responseMode: "decoded-and-response",
    })
    expect(response.status).toBe(206)
    expect(response.headers["content-type"]).toBe("application/octet-stream")
    if (!isRangeValue(value)) throw new Error("Expected the range answer")
    expect(value.headers["content-range"]).toBe(media.contentRange)
    expect(Array.from(value.body)).toStrictEqual(media.range)
  }).pipe(Effect.provide(TestLayer)))

it.effect("answers an unsatisfiable range with the declared 416 error", () =>
  Effect.gen(function*() {
    const client = yield* makeClient
    const response = yield* client.media.read({
      params: { key: "shot-a-390.png" },
      headers: { range: "bytes=80-99" },
      responseMode: "response-only",
    })
    expect(response.status).toBe(416)
    const error = yield* client.media.read({
      params: { key: "shot-a-390.png" },
      headers: { range: "bytes=80-99" },
    }).pipe(Effect.flip)
    expect(error._tag).toBe("RangeNotSatisfiable")
  }).pipe(Effect.provide(TestLayer)))

it("recognizes the range response header identifier", () => {
  for (const value of [undefined, null, 0, {}]) expect(isRangeValue(value)).toBe(false)
  expect(isRangeValue({ [HttpApiSchema.WithHeadersValueTypeId]: true })).toBe(true)
})
