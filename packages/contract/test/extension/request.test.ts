import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { decodeAppRequest, decodeRuntimeRequest } from "@easter-review-desk/extension-messages/extension-messages"
import { expectDecodeFailure } from "./assertions.ts"

const sides = [
  ["application", decodeAppRequest],
  ["runtime bridge", decodeRuntimeRequest],
] as const

const atLimit = "a".repeat(contractConfig.envelopeIdLength)
const overLimit = "a".repeat(contractConfig.envelopeIdLength + 1)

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

    it.effect("accepts an id at the limit", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "capture", id: atLimit }
        expect(yield* decode(input)).toEqual(input)
      }))

    it.effect("refuses the first oversized id", () =>
      expectDecodeFailure(decode, { reviewDesk: "capture", id: overLimit }))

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

    it.effect("refuses an id inherited from the object prototype", () =>
      Effect.acquireUseRelease(
        Effect.sync(() => Object.defineProperty(Object.prototype, "id", { value: "inherited", configurable: true })),
        () => expectDecodeFailure(decode, { reviewDesk: "hello" }),
        () => Effect.sync(() => { Reflect.deleteProperty(Object.prototype, "id") }),
      ))

    it.effect("accepts a request whose prototype is null", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "hello", id: "hello-1" }
        Reflect.setPrototypeOf(input, null)
        const decoded = yield* decode(input)
        expect(decoded).toEqual({ reviewDesk: "hello", id: "hello-1" })
      }))

    it.effect("refuses an extra key", () =>
      expectDecodeFailure(decode, { reviewDesk: "hello", id: "hello-1", extra: true }))

    it.effect("refuses an extra key that is not enumerable", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "hello", id: "hello-1" }
        Object.defineProperty(input, "extra", { value: true, enumerable: false })
        yield* expectDecodeFailure(decode, input)
      }))

    it.effect("refuses an extra symbol key", () =>
      expectDecodeFailure(decode, { reviewDesk: "hello", id: "hello-1", [Symbol("extra")]: true }))

    it.effect("refuses a reply in the request direction", () =>
      expectDecodeFailure(decode, { reviewDesk: "refused", id: "refused-1" }))

    it.effect("refuses a value that is not a plain object", () =>
      Effect.gen(function* () {
        for (const input of [null, [], new Date(0)]) {
          yield* expectDecodeFailure(decode, input)
        }
      }))
  })
}
