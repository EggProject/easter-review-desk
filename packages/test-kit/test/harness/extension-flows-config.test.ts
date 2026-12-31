import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { decodeFlows, flows, scale, scaleArgument } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { decodeScreens, settings } from "../../browser/theme-screens/settings.ts"
import { geistFaces, referenceFile } from "../../goldens/extension-flows/panel.ts"

const root = join(import.meta.dirname, "../../../..")
const sha = (path: string) => createHash("sha256").update(readFileSync(join(root, path))).digest("hex")

it.effect("matches the approved panel and each independently installed Geist face", () => Effect.sync(() => {
  expect(sha(referenceFile.path)).toBe(referenceFile.sha256)
  expect(Object.keys(geistFaces)).toHaveLength(5)
  for (const [name, expected] of Object.entries(geistFaces)) {
    expect(sha(`packages/test-kit/node_modules/@fontsource-variable/geist/files/${name}.woff2`)).toBe(expected)
  }
  expect(scaleArgument).toBe(`--force-device-scale-factor=${String(scale)}`)
  expect(Object.isFrozen(flows.chrome.hinting)).toBe(true)
  expect(geistFaces).toBe(settings.geistFaces)
  expect(Object.isFrozen(geistFaces)).toBe(true)
}))

it.effect("rejects missing or malformed digests in the shared font settings", () => Effect.sync(() => {
  const incomplete = { ...settings }
  Reflect.deleteProperty(incomplete, "geistFaces")
  expect(() => decodeScreens(incomplete)).toThrow()
  expect(() => decodeScreens({ ...settings, geistFaces: null })).toThrow()
  for (const name of Object.keys(geistFaces)) {
    const faces = { ...geistFaces }
    Reflect.deleteProperty(faces, name)
    expect(() => decodeScreens({ ...settings, geistFaces: faces })).toThrow()
    expect(() => decodeScreens({ ...settings, geistFaces: { ...faces, [name]: "x".repeat(64) } })).toThrow()
  }
}))

it.effect("checks required keys, nested values, ranges and related bounds", () => Effect.sync(() => {
  for (const key of Object.keys(flows)) {
    const incomplete = { ...flows }
    Reflect.deleteProperty(incomplete, key)
    expect(() => decodeFlows(incomplete)).toThrow()
    expect(() => decodeFlows({ ...flows, [key]: null })).toThrow()
  }
  for (const change of [
    { ancestorLimit: 0 }, { ancestorLimit: 1.5 }, { repetitions: 1 }, { repetitions: 2 ** 31 },
    { wheel: { ...flows.wheel, deltaY: 0 } }, { wheel: { ...flows.wheel, steps: 1.5 } }, { steps: { scroll: 0 } },
    { unknown: 1 }, { marks: { ...flows.marks, extra: 1 } }, { stacked: { width: 1 } }, { headless: true },
    { evidenceDirectory: "issue-533" }, { locale: "!" }, { timezoneId: "unknown" },
    { panelDigest: "a".repeat(63) }, { geistFaces },
    { pictureHeight: flows.previewHeight + 1 }, { frameTolerance: 0 }, { mergeRows: -1 }, { headerGap: 0.5 },
    { chrome: { ...flows.chrome, hinting: [] } }, { chrome: { ...flows.chrome, raster: "--disable-partial-raster" } },
    { screenshot: { ...flows.screenshot, scale: "css" } },
  ]) expect(() => decodeFlows({ ...flows, ...change })).toThrow()
  expect(decodeFlows({ ...flows, ancestorLimit: 1, repetitions: 2 })).toMatchObject({ ancestorLimit: 1, repetitions: 2 })
  expect(decodeFlows({ ...flows, mergeRows: 0, headerGap: 0, pictureHeight: flows.previewHeight }).mergeRows).toBe(0)
}))

it.effect("applies alternate JSON to width checks and digest selection", () => Effect.promise(async () => {
  vi.resetModules()
  vi.doMock("@easter-review-desk/test-fixtures/config/extension-flows.json", () => ({ default: {
    ...flows, frameTolerance: 0.5, panelDigest: "0".repeat(64),
  } }))
  const alternate = { ...geistFaces, "geist-latin-wght-normal": "0".repeat(64) }
  vi.doMock("../../config/theme-screens.json", () => ({ default: { ...settings, geistFaces: alternate } }))
  try {
    const panel = await import("../../goldens/extension-flows/panel.ts")
    const { widthProblems } = await import("../../browser/extension-flows/frames.ts")
    expect(panel.geistFaces).toEqual(alternate)
    expect(sha(panel.referenceFile.path)).not.toBe(panel.referenceFile.sha256)
    const frame = { width: 100, dpr: scale, frameWidth: 100, overflow: 0, client: 102 }
    expect(widthProblems([frame], "fit", 1)).toEqual([])
    expect(widthProblems([{ ...frame, frameWidth: 99.5 }], "fit", 1)).not.toEqual([])
  } finally {
    vi.doUnmock("../../config/theme-screens.json")
    vi.doUnmock("@easter-review-desk/test-fixtures/config/extension-flows.json")
    vi.resetModules()
  }
}))
