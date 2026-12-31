import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { BoundFrameReady, FrameBinding, bundlePath } from "@easter-review-desk/frame-messages/frame-messages"

it.effect("checks the receipt of a ready message and preserves the encoded path", () => Effect.sync(() => {
  const token = "b".repeat(32)
  const path = bundlePath("a/b", 1, "dir/a b.html")
  expect(path).toBe("/html/a%2Fb/1/dir/a%20b.html")
  const binding = { reviewId: "a/b", round: 1, path, token, proof: "c".repeat(64) }
  const message = { desk: "ready", token, receipt: JSON.stringify(binding) }
  const decode = Schema.decodeUnknownSync(BoundFrameReady)
  expect(decode(message).receipt).toEqual(binding)
  for (const input of [{ language: 3 }, { ...binding, proof: "bad" }, { ...binding, round: 0 }]) {
    expect(Schema.is(FrameBinding)(input)).toBe(false)
    expect(() => decode({ ...message, receipt: JSON.stringify(input) })).toThrow()
  }
}))
