import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { decodeParity, htmlEvidence, parity, scale } from "../../browser/prototype-parity/config.ts"
import { comparisonBuffer } from "../../browser/prototype-parity/shared/compare.ts"
import { geistFaces, referenceFile } from "../../goldens/prototype-parity/html-extension/panel.ts"

const root = join(import.meta.dirname, "../../../..")
const sha = (path: string) => createHash("sha256").update(readFileSync(join(root, path))).digest("hex")

it.effect("matches the approved panel and each independently installed Geist face", () => Effect.sync(() => {
  expect(sha(referenceFile.path)).toBe(referenceFile.sha256)
  expect(Object.keys(geistFaces)).toHaveLength(5)
  for (const [name, expected] of Object.entries(geistFaces)) {
    expect(sha(`apps/extension/node_modules/@fontsource-variable/geist/files/${name}.woff2`)).toBe(expected)
  }
  expect(htmlEvidence).toBe(join(root, "docs/evidence/issue-83/html-extension"))
  expect(comparisonBuffer(3, 5)).toBe(61)
  expect(() => comparisonBuffer(0.5, 1)).toThrow()
  expect(() => comparisonBuffer(0, 1)).toThrow()
  expect(() => comparisonBuffer(0xffffffff, 0xffffffff)).toThrow()
  expect(Object.isFrozen(parity.chrome.hinting)).toBe(true)
  expect(Object.isFrozen(parity.geistFaces)).toBe(true)
}))

it.effect("checks required keys, nested values, ranges and related bounds", () => Effect.sync(() => {
  for (const key of Object.keys(parity)) {
    const incomplete = { ...parity }
    Reflect.deleteProperty(incomplete, key)
    expect(() => decodeParity(incomplete)).toThrow()
    expect(() => decodeParity({ ...parity, [key]: null })).toThrow()
  }
  for (const change of [
    { wheel: { ...parity.wheel, deltaY: 0 } }, { wheel: { ...parity.wheel, steps: 1.5 } },
    { unknown: 1 }, { mobile: { ...parity.mobile, extra: 1 } }, { stacked: { width: 1 } },
    { evidenceDirectory: ".." }, { extensionBuild: "a/../b" }, { locale: "!" }, { timezoneId: "unknown" },
    { panelDigest: "a".repeat(63) }, { geistFaces: { ...geistFaces, "geist-latin-wght-normal": "x".repeat(64) } },
    { bufferExtraBytes: -1 }, { bufferExtraBytes: 2 ** 31 }, { repetitions: 1 }, { panelTimeoutMs: 1.5 },
    { pictureHeight: parity.previewHeight + 1 }, { frameTolerance: 0 }, { thumbTolerance: Infinity },
    { changedRgbDistance: 766 }, { chrome: { ...parity.chrome, hinting: [] } }, { screenshot: { ...parity.screenshot, scale: "css" } },
  ]) expect(() => decodeParity({ ...parity, ...change })).toThrow()
  expect(decodeParity({ ...parity, changedRgbDistance: 765, dividerDistance: 0, mergeRows: 0 }).mergeRows).toBe(0)
}))

it.effect("applies alternate JSON to buffer, paths, width checks and digest selection", () => Effect.promise(async () => {
  vi.resetModules()
  vi.doMock("../../config/prototype-parity.json", () => ({ default: {
    ...parity, evidenceDirectory: "alternate", bufferExtraBytes: 0, frameTolerance: 0.5,
    panelDigest: "0".repeat(64),
  } }))
  try {
    const alternate = await import("../../browser/prototype-parity/config.ts")
    const compare = await import("../../browser/prototype-parity/shared/compare.ts")
    const panel = await import("../../goldens/prototype-parity/html-extension/panel.ts")
    const { widthProblems } = await import("../../browser/prototype-parity/html-extension/frames.ts")
    expect(compare.comparisonBuffer(3, 5)).toBe(60)
    expect(alternate.htmlEvidence).toBe(join(root, "docs/evidence/alternate/html-extension"))
    expect(sha(panel.referenceFile.path)).not.toBe(panel.referenceFile.sha256)
    const frame = { width: 100, dpr: scale, frameWidth: 100, overflow: 0, client: 102 }
    expect(widthProblems([frame], "fit", 1)).toEqual([])
    expect(widthProblems([{ ...frame, frameWidth: 99.5 }], "fit", 1)).not.toEqual([])
  } finally {
    vi.doUnmock("../../config/prototype-parity.json")
    vi.resetModules()
  }
}))
