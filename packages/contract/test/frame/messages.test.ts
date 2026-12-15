import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { BoundFrameReady, frameReceiptLimit } from "../../src/frame/messages.ts"

const binding = {
  reviewId: "review", round: 1, path: "index.html", token: "a".repeat(32), proof: "b".repeat(64),
}
const receipt = JSON.stringify(binding)
const ready = (value: string) => ({ desk: "ready", token: "a".repeat(32), receipt: value })
const padded = (length: number) => receipt + " ".repeat(length - receipt.length)

it.effect("accepts a receipt at the size limit and rejects one over it", () => Effect.sync(() => {
  expect(Schema.decodeUnknownSync(BoundFrameReady)(ready(padded(frameReceiptLimit))).receipt).toEqual(binding)
  expect(() => Schema.decodeUnknownSync(BoundFrameReady)(ready(padded(frameReceiptLimit + 1)))).toThrow()
}))

it.effect("sizes the limit for the largest supported signed package identity", () => Effect.sync(() => {
  const largest = {
    reviewId: "a".repeat(36),
    round: Number.MAX_SAFE_INTEGER,
    path: "\u0001".repeat(0xffff),
    token: "a".repeat(32),
    proof: "b".repeat(64),
  }
  expect(JSON.stringify(largest).length).toBeLessThanOrEqual(frameReceiptLimit)
}))
