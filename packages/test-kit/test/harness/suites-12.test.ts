import { decodeDocs, docs, walkthroughOptions } from "../../browser/product-docs/config.ts"
import { decodePrototype, prototypeDist } from "@easter-review-desk/test-fixtures/prototype/config"
import { assertFrameQuality } from "../../browser/media-http/frame-quality.ts"
import * as intakeSettings from "../../browser/intake-observation/config.ts"
import * as lifecycleSettings from "../../browser/lifecycle-observation/config.ts"
import * as markSettings from "../../browser/mark-storage/config.ts"
import * as mediaSettings from "../../browser/media-http/config.ts"
import * as querySettings from "../../browser/query-observation/config.ts"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"

for (const { decodeSuite, resolveEvidence, settings } of [
  intakeSettings,
  lifecycleSettings,
  markSettings,
  mediaSettings,
  querySettings,
]) {
  it.effect(`resolves and validates ${settings.evidence}`, () => Effect.sync(() => {
    expect(Object.isFrozen(settings)).toBe(true)
    const evidence = "../../../../docs/evidence/alternate/scene.png"
    expect(resolveEvidence(decodeSuite({ ...settings, evidence }).evidence))
      .toBe(join(import.meta.dirname, evidence))
    for (const key of Object.keys(settings)) {
      const missing = Object.fromEntries(Object.entries(settings).filter(([field]) => key !== field))
      expect(() => decodeSuite(missing)).toThrow()
    }
    for (const invalid of [null, {}, { ...settings, typo: true }]) {
      expect(() => decodeSuite(invalid)).toThrow()
    }
    for (const path of [false, "", "/tmp/test.png", "../bad.png", evidence + "?q", evidence + "/../test.png"]) {
      expect(() => decodeSuite({ ...settings, evidence: path })).toThrow()
    }
  }))
}

it.effect("separates selected and adjacent frame quality with inclusive limits", () => Effect.sync(() => {
  const { decodeSuite, settings } = mediaSettings
  const alternate = decodeSuite({ ...settings, selectedMinDb: 0.5, neighborMaxDb: 0, seekDigits: 0 })
  const boundary = { at2: 0, at3: 0.5, at4: 0 }
  assertFrameQuality(boundary, alternate)
  for (const change of [{ at2: 0.1 }, { at3: 0.4 }, { at4: 0.1 }]) {
    expect(() => { assertFrameQuality({ ...boundary, ...change }, alternate) }).toThrow()
  }
  for (const change of [
    { selectedMinDb: settings.neighborMaxDb }, { neighborMaxDb: settings.selectedMinDb + 1 },
    { neighborMaxDb: -1 }, { selectedMinDb: Infinity }, { selectedMinDb: "50" },
    { seekDigits: -1 }, { seekDigits: 1.5 },
  ]) expect(() => decodeSuite({ ...settings, ...change })).toThrow()
}))

it.effect("uses walkthrough settings for Chrome, opt-in and scenes", () => Effect.sync(() => {
  expect(Object.isFrozen(docs)).toBe(true)
  const alternate = decodeDocs({
    ...docs, windowWidth: 1200, windowHeight: 900, deviceScaleFactor: 1.5,
    rendererAccessibility: false, language: "fr-FR",
    evidencePrefix: "../../docs/evidence/alternate/run-", fitWidthPx: 0,
  })
  const run = walkthroughOptions(alternate, "1")
  expect(run.args).toEqual(["--window-size=1200,900", "--force-device-scale-factor=1.5", "--lang=fr-FR"])
  expect(run.scene("html")).toBe(join(process.cwd(), "../../docs/evidence/alternate/run-html.png"))
  expect(run).toMatchObject({ enabled: true, fitWidthPx: 0 })
  expect(() => decodeDocs({ ...alternate, pageTimeoutMs: 42 })).toThrow()
  expect(() => decodeDocs({ ...alternate, testTimeoutMs: 123 })).toThrow()
  for (const value of [undefined, "", "true", "0"]) expect(walkthroughOptions(docs, value).enabled).toBe(false)
  expect(walkthroughOptions({ ...docs, rendererAccessibility: true }, "1").args).toContain("--force-renderer-accessibility")
  for (const key of Object.keys(docs)) {
    const missing = Object.fromEntries(Object.entries(docs).filter(([field]) => key !== field))
    expect(() => decodeDocs(missing)).toThrow()
  }
  for (const change of [
    { typo: true }, { language: "invalid!" }, { rendererAccessibility: "true" }, { windowWidth: -1 },
    { windowHeight: 0 }, { deviceScaleFactor: Infinity }, { deviceScaleFactor: 0 }, { fitWidthPx: -1 },
    { pageTimeoutMs: 0 }, { testTimeoutMs: 2147483648 }, { optIn: "0" },
    { extensionBuild: "../../apps/extension/../wrong" }, { language: "" }, { viewportHeight: 0 },
    { fitWidthPx: docs.viewportWidth }, { viewportWidth: 0 },
    { evidencePrefix: "../../docs/evidence/../bad" }, { testTimeoutMs: 1, pageTimeoutMs: 2 },
  ]) expect(() => decodeDocs({ ...docs, ...change })).toThrow()
}))

it.effect("resolves the configured prototype directory relative to the fixture", () => Effect.sync(() => {
  const webBuild = "../../../../apps/web/alternate/"
  expect(prototypeDist(decodePrototype({ webBuild })).href)
    .toBe(new URL(webBuild, import.meta.url).href)
  for (const invalid of [{}, { webBuild, extra: true }, { webBuild: false }, { webBuild: webBuild.slice(0, -1) },
    { webBuild: "/tmp/" }, { webBuild: webBuild + "../" }]) expect(() => decodePrototype(invalid)).toThrow()
}))
