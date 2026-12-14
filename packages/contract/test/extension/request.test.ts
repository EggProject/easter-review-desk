import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { decodeAppRequest, decodeRuntimeRequest } from "../../src/extension/decode.ts"
import { expectDecodeFailure } from "./assertions.ts"

const sides = [
  ["application", decodeAppRequest],
  ["runtime bridge", decodeRuntimeRequest],
] as const

const id100 = "a".repeat(100)
const id101 = "a".repeat(101)

for (const [side, decode] of sides) {
  describe(`${side} side`, () => {
    it.effect("accepts a hello request unchanged", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "hello", id: "hello-1" }
        const decoded = yield* decode(input)
        expect(decoded).toEqual(input)
        expect(Object.keys(decoded)).toEqual(["reviewDesk", "id"])
      }))

    it.effect("accepts a capture request unchanged", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "capture", id: "capture-1" }
        const decoded = yield* decode(input)
        expect(decoded).toEqual(input)
        expect(Object.keys(decoded)).toEqual(["reviewDesk", "id"])
      }))

    it.effect("accepts a 100 character id", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "capture", id: id100 }
        expect(yield* decode(input)).toEqual(input)
      }))

    it.effect("refuses a 101 character id", () =>
      expectDecodeFailure(decode, { reviewDesk: "capture", id: id101 }))

    it.effect("refuses a numeric id", () =>
      expectDecodeFailure(decode, { reviewDesk: "hello", id: 7 }))

    it.effect("refuses a request without id", () =>
      expectDecodeFailure(decode, { reviewDesk: "hello" }))

    it.effect("refuses an id inherited from a prototype", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "hello" }
        Reflect.setPrototypeOf(input, { id: "inherited" })
        yield* expectDecodeFailure(decode, input)
      }))

    it.effect("accepts a request whose prototype is null", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "hello", id: "hello-1" }
        Reflect.setPrototypeOf(input, null)
        const decoded = yield* decode(input)
        expect(decoded).toEqual({ reviewDesk: "hello", id: "hello-1" })
      }))

    it.effect("refuses an extra key", () =>
      expectDecodeFailure(decode, { reviewDesk: "hello", id: "hello-1", extra: true }))

    it.effect("refuses a reply in the request direction", () =>
      expectDecodeFailure(decode, {
        reviewDesk: "ready",
        id: "hello-1",
        version: "1.0.0",
      }))

    it.effect("refuses a value that is not a plain object", () =>
      Effect.gen(function* () {
        for (const input of [null, [], new Date(0)]) {
          yield* expectDecodeFailure(decode, input)
        }
      }))
  })
}
