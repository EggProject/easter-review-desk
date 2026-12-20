import { isAboveSelection } from "../../browser/text-diff/selection.ts"
import { fileURLToPath } from "node:url"
import * as crops from "../../browser/image-crops/config.ts"
import * as marks from "../../browser/image-marks/config.ts"
import * as variants from "../../browser/image-variants/config.ts"
import * as diff from "../../browser/text-diff/config.ts"
import * as video from "../../browser/video-marks/config.ts"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"

it.effect("validates the five media and text fixture configurations before use", () => Effect.sync(() => {
  for (const { suite, decodeSettings, evidencePath } of [crops, marks, variants, diff, video]) {
    expect(Object.isFrozen(suite)).toBe(true)
    expect(evidencePath(suite.evidence)).toBe(fileURLToPath(new URL(
      "../../../../docs/evidence/" + suite.evidence, import.meta.url
    )))
    expect(() => decodeSettings({ ...suite, typo: true })).toThrow()
    for (const key of Object.keys(suite)) {
      expect(() => decodeSettings(Object.fromEntries(Object.entries(suite).filter(([k]) => k !== key)))).toThrow()
      expect(() => decodeSettings({ ...suite, [key]: null })).toThrow()
      const current: unknown = Reflect.get(suite, key)
      for (const invalid of typeof current === "number" ? [-1, NaN, Infinity, "1"] : ["", "../escape", "/tmp/file"]) {
        expect(() => decodeSettings({ ...suite, [key]: invalid })).toThrow()
      }
    }
    const alternate = decodeSettings({ ...suite, evidence: "trial/" + suite.evidence })
    expect(evidencePath(alternate.evidence)).toBe(fileURLToPath(new URL(
      "../../../../docs/evidence/trial/" + suite.evidence, import.meta.url
    )))
  }
}))

it.effect("keeps inclusive zero tolerances and rejects impossible fixture comparisons", () => Effect.sync(() => {
  expect(diff.decodeSettings({ ...diff.suite, buttonTolerancePx: 0 }).buttonTolerancePx).toBe(0)
  expect(() => diff.decodeSettings({ ...diff.suite, maxPresses: 1.5 })).toThrow()
  expect(() => crops.decodeSettings({ evidence: "trial/file.jpg" })).toThrow()
  expect(() => marks.decodeSettings({ ...marks.suite, savedDigits: 101 })).toThrow()
  expect(() => marks.decodeSettings({ ...marks.suite, relativeTolerance: 0 })).toThrow()
  expect(() => variants.decodeSettings({ ...variants.suite, sliderLimitPercent: 101 })).toThrow()
  expect(() => variants.decodeSettings({ ...variants.suite, minRedrawShift: 1 })).toThrow()
  for (const change of [
    { executableMode: 0o644 }, { executableMode: 0o1755 }, { stateTimeoutMs: 0 },
    { paddingBytes: 7 }, { prefixBytes: video.suite.paddingBytes },
    { playedSeconds: video.suite.pauseSeconds }, { frameToleranceSeconds: 0 },
  ]) {
    expect(() => video.decodeSettings({ ...video.suite, ...change })).toThrow()
  }
  expect(video.decodeSettings({ ...video.suite, tickTolerancePx: 0, timeDigits: 0 })).toMatchObject({
    tickTolerancePx: 0, timeDigits: 0,
  })
}))

it.effect("uses the configured pixel allowance at both selection boundaries", () => Effect.sync(() => {
  const selection = { left: 0, right: 10, top: 10 }
  const exact = diff.decodeSettings({ ...diff.suite, buttonTolerancePx: 0 })
  const relaxed = diff.decodeSettings({ ...diff.suite, buttonTolerancePx: 1 })
  const aligned = { x: 0, y: 0, width: 10, height: 10 }
  expect(isAboveSelection(aligned, selection, exact)).toBe(true)
  for (const button of [{ ...aligned, x: -1 }, { ...aligned, y: 1 }]) {
    expect(isAboveSelection(button, selection, exact)).toBe(false)
    expect(isAboveSelection(button, selection, relaxed)).toBe(true)
  }
}))

it.effect("rejects deliveries that cannot show frame zero or already contain the seek frame", () => Effect.sync(() => {
  // Packet ends in the original recording, before the fixture inserts its free box.
  const firstEnd = video.suite.paddingBytes + 4158
  const targetEnd = video.suite.paddingBytes + 6091
  for (const prefixBytes of [firstEnd - 1, targetEnd]) {
    expect(() => video.decodeSettings({ ...video.suite, prefixBytes })).toThrow()
  }
  for (const prefixBytes of [firstEnd, targetEnd - 1]) {
    expect(video.decodeSettings({ ...video.suite, prefixBytes }).prefixBytes).toBe(prefixBytes)
  }
}))

it.effect("keeps playback checks inside the recording and distinguishes adjacent presentations", () => Effect.sync(() => {
  for (const change of [
    { resumedSeconds: 8 }, { pauseSeconds: 8 }, { frameToleranceSeconds: 1 / 24 },
  ]) {
    expect(() => video.decodeSettings({ ...video.suite, ...change })).toThrow()
  }
}))
