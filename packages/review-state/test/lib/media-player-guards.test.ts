import { expect, it } from "@effect/vitest"
import { expectTypeOf } from "vitest"
import { hasAutoResolutionSource, isFraction, isPositiveNumber, isRecord } from "@easter-review-desk/review-state/lib/media-player-guards"

const primitives = [undefined, null, false, "1", 1, 1n, Symbol()]
const invalidNumbers = [undefined, null, false, "1", 1n, Symbol(), {}, [], NaN, Infinity, -Infinity]

it("reads player preferences only from records", () => {
  expect(isRecord({})).toBe(true)
  expect(isRecord({ volume: 1 })).toBe(true)
  for (const value of [...primitives, []]) expect(isRecord(value)).toBe(false)
})

it("accepts volume from silent to full, including both endpoints", () => {
  for (const value of [0, 0.5, 1]) expect(isFraction(value)).toBe(true)
  for (const value of [...invalidNumbers, -Number.EPSILON, 1 + Number.EPSILON]) expect(isFraction(value)).toBe(false)
})

it("accepts only positive finite playback rates and saved times", () => {
  for (const value of [Number.MIN_VALUE, 0.5, 2, Number.MAX_VALUE]) expect(isPositiveNumber(value)).toBe(true)
  for (const value of [...invalidNumbers, -1, 0]) expect(isPositiveNumber(value)).toBe(false)
})

it("requires both a rendition list and a nullable source before applying a resolution cap", () => {
  for (const source of [null, {}, { maxAutoResolution: "720p" }]) {
    expect(hasAutoResolutionSource({ source, videoRenditions: [] })).toBe(true)
  }
  expect(hasAutoResolutionSource({ source: {}, videoRenditions: { length: 0 } })).toBe(true)
  for (const media of [...primitives, [], {}, { source: {} }, { videoRenditions: [] }]) {
    expect(hasAutoResolutionSource(media)).toBe(false)
  }
  for (const value of primitives) {
    expect(hasAutoResolutionSource({ source: {}, videoRenditions: value })).toBe(false)
    if (value !== null) expect(hasAutoResolutionSource({ source: value, videoRenditions: [] })).toBe(false)
  }
  expect(hasAutoResolutionSource({ source: [], videoRenditions: [] })).toBe(false)
})

it("leaves the source resolution unknown when the adapter supplies a number", () => {
  const media: unknown = { source: { maxAutoResolution: 42 }, videoRenditions: [] }
  if (!hasAutoResolutionSource(media)) throw new Error("Expected a source record")
  expectTypeOf(media.source?.maxAutoResolution).toBeUnknown()
  expect(media.source?.maxAutoResolution).toBe(42)
})
