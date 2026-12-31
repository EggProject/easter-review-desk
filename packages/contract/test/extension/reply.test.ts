import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { decodeAppReply, decodeRuntimeReply } from "@easter-review-desk/extension-messages/extension-messages"
import { expectDecodeFailure } from "./assertions.ts"

const sides = [
  ["application", decodeAppReply],
  ["runtime bridge", decodeRuntimeReply],
] as const

const atLimit = "a".repeat(contractConfig.envelopeIdLength)
const overLimit = "a".repeat(contractConfig.envelopeIdLength + 1)

for (const [side, decode] of sides) {
  describe(`${side} side`, () => {
    it.effect("accepts a ready reply with version beside the common fields", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "ready", id: "ready-1", version: "1.0.0" }
        const decoded = yield* decode(input)
        expect(decoded).toEqual(input)
        expect(Object.keys(decoded)).toEqual(["reviewDesk", "id", "version"])
      }))

    it.effect("accepts a refused reply with only the common fields", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "refused", id: "refused-1" }
        const decoded = yield* decode(input)
        expect(decoded).toEqual(input)
        expect(Object.keys(decoded)).toEqual(["reviewDesk", "id"])
      }))

    it.effect("accepts a captured reply with a PNG data URL", () =>
      Effect.gen(function* () {
        const input = {
          reviewDesk: "captured",
          id: "captured-1",
          dataUrl: "data:image/png;base64,AAAA",
        }
        const decoded = yield* decode(input)
        expect(decoded).toEqual(input)
        expect(Object.keys(decoded)).toEqual(["reviewDesk", "id", "dataUrl"])
      }))

    it.effect("accepts a capture-failed reply with an error", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "capture-failed", id: "failed-1", error: "no tab" }
        const decoded = yield* decode(input)
        expect(decoded).toEqual(input)
        expect(Object.keys(decoded)).toEqual(["reviewDesk", "id", "error"])
      }))

    it.effect("refuses a ready reply without version", () =>
      expectDecodeFailure(decode, { reviewDesk: "ready", id: "ready-1" }))

    it.effect("refuses a ready reply with an extra key", () =>
      expectDecodeFailure(decode, {
        reviewDesk: "ready",
        id: "ready-1",
        version: "1.0.0",
        extra: true,
      }))

    it.effect("refuses a ready reply with a numeric version", () =>
      expectDecodeFailure(decode, { reviewDesk: "ready", id: "ready-1", version: 1 }))

    it.effect("refuses a refused reply with an extra key", () =>
      expectDecodeFailure(decode, { reviewDesk: "refused", id: "refused-1", extra: true }))

    it.effect("refuses a captured reply without dataUrl", () =>
      expectDecodeFailure(decode, { reviewDesk: "captured", id: "captured-1" }))

    it.effect("refuses a captured reply with an extra key", () =>
      expectDecodeFailure(decode, {
        reviewDesk: "captured",
        id: "captured-1",
        dataUrl: "data:image/png;base64,AAAA",
        extra: true,
      }))

    it.effect("refuses a captured reply with a jpeg data URL", () =>
      expectDecodeFailure(decode, {
        reviewDesk: "captured",
        id: "captured-1",
        dataUrl: "data:image/jpeg;base64,AAAA",
      }))

    it.effect("refuses a captured reply with a non-string data URL", () =>
      expectDecodeFailure(decode, { reviewDesk: "captured", id: "captured-1", dataUrl: 1 }))

    it.effect("refuses a capture-failed reply without error", () =>
      expectDecodeFailure(decode, { reviewDesk: "capture-failed", id: "failed-1" }))

    it.effect("refuses a capture-failed reply with an extra key", () =>
      expectDecodeFailure(decode, {
        reviewDesk: "capture-failed",
        id: "failed-1",
        error: "no tab",
        extra: true,
      }))

    it.effect("refuses a capture-failed reply with a numeric error", () =>
      expectDecodeFailure(decode, { reviewDesk: "capture-failed", id: "failed-1", error: 1 }))

    it.effect("accepts an id at the limit", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "refused", id: atLimit }
        expect(yield* decode(input)).toEqual(input)
      }))

    it.effect("refuses the first oversized id", () =>
      expectDecodeFailure(decode, { reviewDesk: "refused", id: overLimit }))

    it.effect("refuses a request in the reply direction", () =>
      expectDecodeFailure(decode, { reviewDesk: "hello", id: "hello-1" }))

    it.effect("refuses an extra key that is not enumerable", () =>
      Effect.gen(function* () {
        const input = { reviewDesk: "refused", id: "refused-1" }
        Object.defineProperty(input, "extra", { value: true, enumerable: false })
        yield* expectDecodeFailure(decode, input)
      }))

    it.effect("refuses an extra symbol key", () =>
      expectDecodeFailure(decode, { reviewDesk: "refused", id: "refused-1", [Symbol("extra")]: true }))

    it.effect("refuses a version inherited from the object prototype", () =>
      Effect.acquireUseRelease(
        Effect.sync(() => Object.defineProperty(Object.prototype, "version", { value: "1.0.0", configurable: true })),
        () => expectDecodeFailure(decode, { reviewDesk: "ready", id: "ready-1" }),
        () => Effect.sync(() => { Reflect.deleteProperty(Object.prototype, "version") }),
      ))
  })
}
