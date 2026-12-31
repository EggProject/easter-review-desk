import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { decodeFlows, flows } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { comparisonBuffer } from "../../browser/review-flows/shared/compare.ts"

it.effect("decodes the review-flows settings into a frozen value", () => Effect.sync(() => {
  expect(comparisonBuffer(3, 5)).toBe(61)
  expect(() => comparisonBuffer(0.5, 1)).toThrow()
  expect(() => comparisonBuffer(0, 1)).toThrow()
  expect(() => comparisonBuffer(0xffffffff, 0xffffffff)).toThrow()
  expect(Object.isFrozen(flows)).toBe(true)
  expect(Object.isFrozen(flows.steps)).toBe(true)
}))

it.effect("checks required keys, nested values and ranges", () => Effect.sync(() => {
  for (const key of Object.keys(flows)) {
    const incomplete = { ...flows }
    Reflect.deleteProperty(incomplete, key)
    expect(() => decodeFlows(incomplete)).toThrow()
    expect(() => decodeFlows({ ...flows, [key]: null })).toThrow()
  }
  for (const change of [
    { unknown: 1 }, { evidenceDirectory: "issue-533" }, { mobile: { ...flows.mobile, extra: 1 } }, { stacked: { width: 1 } },
    { steps: { ...flows.steps, batch: 0 } }, { steps: { ...flows.steps, image: 1.5 } }, { locale: "!" }, { timezoneId: "unknown" },
    { bufferExtraBytes: -1 }, { bufferExtraBytes: 2 ** 31 }, { thumbTolerance: 0 }, { thumbTolerance: Infinity },
    { changedRgbDistance: 0 }, { changedRgbDistance: 766 }, { sliderHits: 0 }, { differenceHits: 0 }, { dividerDistance: -1 },
    { colorScheme: "sepia" }, { screenshot: { ...flows.screenshot, scale: "css" } },
  ]) expect(() => decodeFlows({ ...flows, ...change })).toThrow()
  expect(decodeFlows({ ...flows, changedRgbDistance: 765, dividerDistance: 0, bufferExtraBytes: 0 }).dividerDistance).toBe(0)
}))

it.effect("applies alternate JSON to the comparison buffer", () => Effect.promise(async () => {
  vi.resetModules()
  vi.doMock("@easter-review-desk/test-fixtures/config/review-flows.json", () => ({ default: { ...flows, bufferExtraBytes: 0 } }))
  try {
    const compare = await import("../../browser/review-flows/shared/compare.ts")
    expect(compare.comparisonBuffer(3, 5)).toBe(60)
  } finally {
    vi.doUnmock("@easter-review-desk/test-fixtures/config/review-flows.json")
    vi.resetModules()
  }
}))
