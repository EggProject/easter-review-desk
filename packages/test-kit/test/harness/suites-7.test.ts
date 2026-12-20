import * as anchor from "../../browser/html-anchor/config.ts"
import * as capture from "../../browser/html-mark-capture/config.ts"
import * as serving from "../../browser/html-serving/config.ts"
import * as variants from "../../browser/html-variants/config.ts"
import * as viewer from "../../browser/html-viewer/config.ts"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"

it.effect("validates HTML suite settings before launching fixtures", () => Effect.sync(() => {
  for (const { options, decodeSettings } of [anchor, capture, serving, variants, viewer]) {
    expect(Object.isFrozen(options)).toBe(true)
    expect(Object.isFrozen(options.viewport)).toBe(true)
    expect(options.deviceScaleFactor).toBe(1)
    const reject = (input: unknown) => { expect(() => decodeSettings(input)).toThrow() }
    reject(null)
    reject({ ...options, unknown: true })
    for (const key of Object.keys(options)) {
      reject(Object.fromEntries(Object.entries(options).filter(([field]) => field !== key)))
      reject({ ...options, [key]: null })
    }
    for (const viewport of [{ width: 0, height: 1 }, { ...options.viewport, extra: 1 }, { height: 1 }]) {
      reject({ ...options, viewport })
    }
    for (const evidenceDirectory of ["", "..", "/tmp", "a/b", "%2e%2e"]) reject({ ...options, evidenceDirectory })
    reject({ ...options, deviceScaleFactor: 2 })
    expect(decodeSettings({ ...options, evidenceDirectory: "alternate" }).evidenceDirectory).toBe("alternate")
  }
  for (const changes of [
    { minSelectorLength: 0 }, { minSelectorLength: anchor.options.maxSelectorLength + 1 },
    { minFrameWidthPx: anchor.options.maxFrameWidthPx + 1 }, { edgeTolerancePx: Infinity },
    { pinchScale: 1 }, { resetScale: 2 }, { zoomLevels: [] }, { zoomLevels: [2, 2] },
  ]) expect(() => anchor.decodeSettings({ ...anchor.options, ...changes })).toThrow()
  for (const changes of [
    { precision: -1 }, { precision: 0.1 }, { selectionSteps: 0 }, { cancelSteps: -1 },
    { actionTimeoutMs: 0 }, { actionTimeoutMs: 2 ** 31 },
    { mobileViewport: { ...capture.options.mobileViewport, width: 390 } },
    { zoomViewport: capture.options.viewport }, { animations: "allow" }, { cropTolerancePx: -1 },
  ]) expect(() => capture.decodeSettings({ ...capture.options, ...changes })).toThrow()
  const narrow = { ...capture.options.mobileViewport, width: 389 }
  expect(capture.decodeSettings({ ...capture.options, mobileViewport: narrow }).mobileViewport).toEqual(narrow)
  expect(capture.decodeSettings({ ...capture.options, precision: 0, cropTolerancePx: 0 })).toMatchObject({
    precision: 0, cropTolerancePx: 0,
  })
  expect(() => variants.decodeSettings({ ...variants.options, unrouteBehavior: "skip" })).toThrow()
  expect(() => variants.decodeSettings({ ...variants.options, readyTimeoutMs: 2 ** 31 })).toThrow()
  for (const changes of [
    { dragSteps: 0 }, { documentTolerancePx: -1 }, { minRatioChange: 1 },
    { scrollTolerancePx: viewer.options.minOverflowPx },
  ]) expect(() => viewer.decodeSettings({ ...viewer.options, ...changes })).toThrow()
}))

it.effect("applies alternate edge tolerance at the inclusive boundary", () => Effect.promise(async () => {
  vi.resetModules()
  vi.doMock("../../config/html-anchor.json", () => ({
    default: { ...anchor.options, edgeTolerancePx: 0.125, evidenceDirectory: "alternate" },
  }))
  try {
    const { closeEdges } = await import("../../browser/html-anchor/marks.ts")
    const box = { left: 0, top: 0, width: 10, height: 10 }
    expect(closeEdges(box, { ...box, left: 0.125 })).toBe(true)
    expect(closeEdges(box, { ...box, left: 0.126 })).toBe(false)
    const alternate = await import("../../browser/html-anchor/config.ts")
    expect(alternate.evidence.pathname.endsWith("/docs/evidence/alternate/")).toBe(true)
  } finally {
    vi.doUnmock("../../config/html-anchor.json")
    vi.resetModules()
  }
}))
