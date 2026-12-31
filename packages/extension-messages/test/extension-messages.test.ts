import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { decodeAppRequest, decodeRuntimeRequest } from "@easter-review-desk/extension-messages/extension-messages"
import { isCaptureRequest } from "@easter-review-desk/extension-messages/guard"

it.effect("agrees across the isolated bridge, Desk and runtime", () => Effect.gen(function* () {
  const request = { reviewDesk: "capture", id: "x".repeat(100) }
  expect(isCaptureRequest(request)).toBe(true)
  for (const decode of [decodeAppRequest, decodeRuntimeRequest]) {
    expect(yield* decode(request)).toEqual(request)
    for (const input of [null, undefined, { language: 3 }, { ...request, id: 1 },
      { ...request, id: request.id + "x" }, { ...request, extra: true }]) {
      expect(isCaptureRequest(input)).toBe(false)
      expect(yield* Effect.isFailure(decode(input))).toBe(true)
    }
  }
}))
